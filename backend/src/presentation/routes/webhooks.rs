use axum::{extract::State, Json};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha512};
use sqlx::{FromRow, Postgres, Transaction};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::error::AppError;
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::settle_payment_intent_tx,
};
use crate::infrastructure::payment::{
    midtrans::MidtransAdapter, PaymentProvider, VerifiedWebhookEvent,
};
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WebhookAckResponse {
    pub ok: bool,
    pub idempotent_duplicate: bool,
    pub order_id: String,
    pub status: String,
}

fn build_webhook_idempotency_key(event: &VerifiedWebhookEvent) -> String {
    let mut hasher = Sha512::new();
    hasher.update(event.order_id.as_bytes());
    hasher.update(b"|");
    hasher.update(event.transaction_status.as_bytes());
    hasher.update(b"|");
    hasher.update(event.status_code.as_bytes());
    if let Some(refund_amt) = event
        .raw_payload
        .get("refund_amount")
        .and_then(|v| v.as_str())
    {
        hasher.update(b"|ra=");
        hasher.update(refund_amt.as_bytes());
    }
    if let Some(refunds) = event.raw_payload.get("refunds").and_then(|v| v.as_array()) {
        for r in refunds {
            let rid = r
                .get("refund_chargeback_id")
                .map(|v| v.to_string())
                .unwrap_or_default();
            let confirmed = r
                .get("bank_confirmed_at")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            hasher.update(format!("|{rid}:{confirmed}").as_bytes());
        }
    }
    format!(
        "{}:{}:{}",
        event.order_id,
        event.transaction_status,
        &hex::encode(hasher.finalize())[..16]
    )
}

#[allow(clippy::too_many_arguments)]
async fn handle_refund_or_chargeback_tx(
    tx: &mut Transaction<'_, Postgres>,
    intent_id: &str,
    intent_user_id: &str,
    intent_purpose: &str,
    intent_ref_id: &str,
    intent_amount_minor: i64,
    prev_status: &str,
    event: &VerifiedWebhookEvent,
) -> Result<&'static str, AppError> {
    let is_chargeback = matches!(
        event.transaction_status.as_str(),
        "chargeback" | "partial_chargeback"
    );

    if let Some(items) = event.raw_payload.get("refunds").and_then(|v| v.as_array()) {
        for item in items {
            let rcid = item
                .get("refund_chargeback_id")
                .map(|v| v.to_string().trim_matches('"').to_string())
                .filter(|s| !s.is_empty() && s != "null")
                .unwrap_or_else(|| format!("cb_{}_{}", intent_id, Uuid::new_v4().simple()));
            let amt_str = item
                .get("refund_amount")
                .and_then(|v| v.as_str())
                .unwrap_or("0");
            let amt_minor = MidtransAdapter::parse_gross_amount_minor(amt_str).unwrap_or(0);
            let bank_confirmed: Option<DateTime<Utc>> = item
                .get("bank_confirmed_at")
                .and_then(|v| v.as_str())
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.with_timezone(&Utc));

            if amt_minor > 0 {
                sqlx::query(
                    r#"
                    INSERT INTO payment_refund_events (
                        refund_chargeback_id, order_id, event_kind, refund_key,
                        amount_minor, bank_confirmed_at, raw_item
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
                    ON CONFLICT (refund_chargeback_id) DO UPDATE SET
                        bank_confirmed_at = COALESCE(EXCLUDED.bank_confirmed_at, payment_refund_events.bank_confirmed_at),
                        raw_item = EXCLUDED.raw_item,
                        updated_at = NOW()
                    "#,
                )
                .bind(&rcid)
                .bind(intent_id)
                .bind(&event.transaction_status)
                .bind(item.get("refund_key").and_then(|v| v.as_str()))
                .bind(amt_minor)
                .bind(bank_confirmed)
                .bind(item)
                .execute(&mut **tx)
                .await?;
            }
        }
    }

    let cumulative_minor: i64 = event
        .raw_payload
        .get("refund_amount")
        .and_then(|v| v.as_str())
        .and_then(|s| MidtransAdapter::parse_gross_amount_minor(s).ok())
        .unwrap_or(intent_amount_minor);

    if is_chargeback {
        sqlx::query(
            r#"
            UPDATE payment_intents
            SET status = 'chargeback_disputed',
                chargeback_amount_minor = GREATEST(chargeback_amount_minor, $1),
                updated_at = NOW()
            WHERE id = $2
            "#,
        )
        .bind(cumulative_minor)
        .bind(intent_id)
        .execute(&mut **tx)
        .await?;

        // Freeze active opportunity/contract & cancel scheduled auto_release_escrow immediately
        if intent_purpose == "escrow_opportunity" {
            sqlx::query(
                "UPDATE opportunities SET status = 'disputed', updated_at = NOW() WHERE id = $1 AND status IN ('open','active','awaiting_approval')",
            )
            .bind(intent_ref_id)
            .execute(&mut **tx)
            .await?;
            sqlx::query(
                "UPDATE escrow_contracts SET escrow_status = 'disputed', updated_at = NOW() WHERE opportunity_id = $1 AND escrow_status IN ('funded','deliverable_submitted','revision_requested')",
            )
            .bind(intent_ref_id)
            .execute(&mut **tx)
            .await?;
            sqlx::query(
                "UPDATE scheduled_jobs SET status = 'cancelled', updated_at = NOW() WHERE job_type = 'auto_release_escrow' AND status = 'pending' AND target_id IN (SELECT id FROM escrow_contracts WHERE opportunity_id = $1)",
            )
            .bind(intent_ref_id)
            .execute(&mut **tx)
            .await?;
        }

        tracing::error!(
            order_id = %intent_id,
            amount_minor = cumulative_minor,
            "CRITICAL FINOPS ALERT: Midtrans chargeback received"
        );
        append_audit_log(
            tx,
            AuditLogInput {
                actor_user_id: Some(intent_user_id),
                actor_role: Some("midtrans_webhook"),
                entity_type: "payment",
                entity_id: intent_id,
                action: "PAYMENT_CHARGEBACK_FREEZE",
                before_state: Some(json!({ "status": prev_status })),
                after_state: json!({
                    "status": "chargeback_disputed",
                    "chargebackAmountMinor": cumulative_minor,
                    "purpose": intent_purpose,
                    "referenceId": intent_ref_id
                }),
            },
        )
        .await?;
        return Ok("chargeback_disputed");
    }

    let next_status =
        if cumulative_minor >= intent_amount_minor && event.transaction_status == "refund" {
            "refunded"
        } else {
            "partially_refunded"
        };

    sqlx::query(
        r#"
        UPDATE payment_intents
        SET status = $1,
            refunded_amount_minor = GREATEST(refunded_amount_minor, $2),
            updated_at = NOW()
        WHERE id = $3
        "#,
    )
    .bind(next_status)
    .bind(cumulative_minor)
    .bind(intent_id)
    .execute(&mut **tx)
    .await?;

    append_audit_log(
        tx,
        AuditLogInput {
            actor_user_id: Some(intent_user_id),
            actor_role: Some("midtrans_webhook"),
            entity_type: "payment",
            entity_id: intent_id,
            action: if next_status == "refunded" {
                "PAYMENT_REFUNDED"
            } else {
                "PAYMENT_PARTIAL_REFUNDED"
            },
            before_state: Some(json!({ "status": prev_status })),
            after_state: json!({
                "status": next_status,
                "refundedAmountMinor": cumulative_minor,
                "grossAmountMinor": intent_amount_minor
            }),
        },
    )
    .await?;

    Ok(next_status)
}

#[utoipa::path(
    post,
    path = "/api/webhooks/midtrans",
    request_body = String,
    responses((status = 200, body = WebhookAckResponse), (status = 400), (status = 401), (status = 404)),
    tag = "Webhooks"
)]
pub async fn midtrans_webhook(
    State(state): State<AppState>,
    body: String,
) -> Result<Json<WebhookAckResponse>, AppError> {
    let adapter = state.payments.midtrans.as_ref().ok_or_else(|| {
        AppError::bad_request("MIDTRANS_SERVER_KEY is not configured on this server.")
    })?;

    // 1. Cryptographic SHA-512 constant-time signature verification
    let event = adapter.verify_webhook(body.as_bytes()).await?;

    // Acknowledge cryptographically verified Midtrans Dashboard "Test notification URL" pings
    let is_test_ping = event.order_id.starts_with("payment_notif_test_")
        || event.order_id.starts_with("test-order-id")
        || event
            .raw_payload
            .get("status_message")
            .and_then(|v| v.as_str())
            .map(|m| m.to_ascii_lowercase().contains("notification test"))
            .unwrap_or(false);
    if is_test_ping {
        return Ok(Json(WebhookAckResponse {
            ok: true,
            idempotent_duplicate: false,
            order_id: event.order_id,
            status: "test_acknowledged".to_string(),
        }));
    }

    let mut tx = begin_financial_tx(&state.db).await?;

    // 2. Ownership & Amount check
    #[derive(FromRow)]
    struct IntentLock {
        #[allow(dead_code)]
        id: String,
        user_id: String,
        purpose: String,
        reference_id: String,
        amount_minor: i64,
        status: String,
    }
    let intent: IntentLock = sqlx::query_as(
        "SELECT id, user_id, purpose, reference_id, amount_minor, status FROM payment_intents WHERE id = $1 FOR UPDATE",
    )
    .bind(&event.order_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Payment intent untuk webhook ini tidak ditemukan."))?;

    if event.gross_amount_minor != intent.amount_minor {
        return Err(AppError::bad_request(format!(
            "Nominal webhook ({}) tidak cocok dengan payment intent ({}).",
            event.gross_amount_minor, intent.amount_minor
        )));
    }

    // 3. Content-aware Idempotency Guard (supports multi-step partial_refund & bank confirmation)
    let idempotency_key = build_webhook_idempotency_key(&event);
    let inserted: Option<String> = sqlx::query_scalar(
        r#"
        INSERT INTO payment_webhook_events (
            id, provider, order_id, transaction_status, signature_verified, idempotency_key, payload
        ) VALUES ($1, $2, $3, $4, true, $5, $6)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id
        "#,
    )
    .bind(format!("wh_{}", &Uuid::new_v4().simple().to_string()[..10]))
    .bind(&event.provider)
    .bind(&event.order_id)
    .bind(&event.transaction_status)
    .bind(&idempotency_key)
    .bind(&event.raw_payload)
    .fetch_optional(&mut *tx)
    .await?;

    if inserted.is_none() {
        tx.commit().await?;
        return Ok(Json(WebhookAckResponse {
            ok: true,
            idempotent_duplicate: true,
            order_id: event.order_id,
            status: intent.status,
        }));
    }

    // 4. Map Midtrans transaction_status
    let next_status = match event.transaction_status.as_str() {
        "settlement" => {
            settle_payment_intent_tx(
                &mut tx,
                &event.order_id,
                event.provider_transaction_id.as_deref(),
                event.payment_type.as_deref(),
                event.va_numbers.clone(),
            )
            .await?;
            "settled"
        }
        "capture" => {
            if event.fraud_status.as_deref().unwrap_or("accept") == "accept" {
                settle_payment_intent_tx(
                    &mut tx,
                    &event.order_id,
                    event.provider_transaction_id.as_deref(),
                    event.payment_type.as_deref(),
                    event.va_numbers.clone(),
                )
                .await?;
                "settled"
            } else {
                "pending"
            }
        }
        "pending" => {
            sqlx::query(
                "UPDATE payment_intents SET payment_type = COALESCE($1, payment_type), va_numbers = COALESCE($2, va_numbers), updated_at = NOW() WHERE id = $3",
            )
            .bind(event.payment_type.as_deref())
            .bind(event.va_numbers.clone())
            .bind(&event.order_id)
            .execute(&mut *tx)
            .await?;
            "pending"
        }
        "expire" => {
            sqlx::query(
                "UPDATE payment_intents SET status = 'expired', updated_at = NOW() WHERE id = $1",
            )
            .bind(&event.order_id)
            .execute(&mut *tx)
            .await?;
            "expired"
        }
        "deny" | "cancel" | "failure" => {
            sqlx::query(
                "UPDATE payment_intents SET status = 'failed', updated_at = NOW() WHERE id = $1",
            )
            .bind(&event.order_id)
            .execute(&mut *tx)
            .await?;
            "failed"
        }
        "refund" | "partial_refund" | "chargeback" | "partial_chargeback" => {
            handle_refund_or_chargeback_tx(
                &mut tx,
                &event.order_id,
                &intent.user_id,
                &intent.purpose,
                &intent.reference_id,
                intent.amount_minor,
                &intent.status,
                &event,
            )
            .await?
        }
        _ => intent.status.as_str(),
    };

    tx.commit().await?;

    Ok(Json(WebhookAckResponse {
        ok: true,
        idempotent_duplicate: false,
        order_id: event.order_id,
        status: next_status.to_string(),
    }))
}
