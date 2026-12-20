use serde_json::json;
use sqlx::{FromRow, PgPool};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::infrastructure::{
    audit::worm_exporter::verify_and_export_audit_worm,
    crypto::pii_cipher::PiiCipher,
    db::{
        audit_repo::{append_audit_log, AuditLogInput},
        begin_financial_tx,
        repositories::{
            execute_escrow_release_tx, fetch_contract_by_id, settle_payment_intent_tx,
            ReleaseComplianceOptions,
        },
    },
    payment::{
        payout::dispatch_queued_payout,
        resilience::{execute_with_full_jitter_backoff, RetryableError},
        PaymentRegistry,
    },
    storage::s3_storage::S3Storage,
    ws::broker::WsEventBroker,
};

#[derive(Debug, FromRow)]
struct ClaimedJob {
    id: Uuid,
    job_type: String,
    target_id: String,
}

pub fn spawn_scheduler(
    pool: PgPool,
    ws_broker: Arc<dyn WsEventBroker>,
    payments: PaymentRegistry,
    s3: S3Storage,
    cipher: PiiCipher,
    config: Arc<AppConfig>,
    shutting_down: Arc<AtomicBool>,
) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(config.scheduler_interval_secs));
        let mut tick_count: u64 = 0;
        loop {
            ticker.tick().await;
            if shutting_down.load(Ordering::Acquire) {
                tracing::info!("Scheduler stopping cleanly for shutdown");
                break;
            }
            tick_count = tick_count.wrapping_add(1);

            if let Err(err) =
                process_due_jobs(&pool, &ws_broker, &s3, &cipher, &payments, &config).await
            {
                tracing::error!(error = %err, "Scheduler tick error");
            }
            if let Err(err) = prune_expired_idempotency_keys(&pool).await {
                tracing::warn!(error = %err, "Idempotency key pruning warning");
            }

            // Reconcile stale pending Midtrans intents (>24h) every ~5 ticks
            if tick_count.is_multiple_of(5) {
                if let Err(err) = reconcile_stale_pending_payments(&pool, &payments).await {
                    tracing::warn!(error = %err, "Midtrans reconciliation warning");
                }
            }

            // Verify immutable audit hash-chain (and export WORM if configured) every ~60 ticks
            if tick_count.is_multiple_of(60) {
                let worm_target = config
                    .audit_worm_s3_bucket
                    .as_deref()
                    .and_then(|b| s3.client().map(|c| (c, b)));
                if let Err(err) = verify_and_export_audit_worm(
                    &pool,
                    worm_target,
                    config.audit_worm_retention_days,
                )
                .await
                {
                    tracing::error!(error = %err, "CRITICAL AUDIT CHECK ERROR");
                }
            }
        }
    });
}

pub async fn prune_expired_idempotency_keys(pool: &PgPool) -> Result<u64, String> {
    let res = sqlx::query(
        r#"
        DELETE FROM idempotency_keys
        WHERE ctid IN (
            SELECT ctid FROM idempotency_keys
            WHERE expires_at <= NOW()
            LIMIT 1000
        )
        "#,
    )
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(res.rows_affected())
}

pub async fn process_due_jobs(
    pool: &PgPool,
    ws_broker: &Arc<dyn WsEventBroker>,
    s3: &S3Storage,
    cipher: &PiiCipher,
    payments: &PaymentRegistry,
    config: &AppConfig,
) -> Result<usize, String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let jobs: Vec<ClaimedJob> = sqlx::query_as(
        r#"
        SELECT id, job_type, target_id
        FROM scheduled_jobs
        WHERE status = 'pending' AND run_at <= NOW()
        ORDER BY run_at ASC
        LIMIT 10
        FOR UPDATE SKIP LOCKED
        "#,
    )
    .fetch_all(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    for job in &jobs {
        sqlx::query(
            "UPDATE scheduled_jobs SET status = 'processing', attempts = attempts + 1, updated_at = NOW() WHERE id = $1",
        )
        .bind(job.id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }
    tx.commit().await.map_err(|e| e.to_string())?;

    let count = jobs.len();
    for job in jobs {
        let outcome = match job.job_type.as_str() {
            "auto_release_escrow" => {
                handle_auto_release(pool, ws_broker, cipher, payments, config, &job.target_id).await
            }
            "auto_release_reminder_24h" => {
                handle_auto_release_reminder(pool, ws_broker, &job.target_id, 24).await
            }
            "auto_release_reminder_60h" => {
                handle_auto_release_reminder(pool, ws_broker, &job.target_id, 60).await
            }
            "auto_refund_unlock_token" => handle_auto_refund_unlock(pool, &job.target_id).await,
            "auto_refund_open_project" => handle_auto_refund_project(pool, &job.target_id).await,
            "expire_contract_offer" => {
                handle_expire_contract_offer(pool, ws_broker, &job.target_id, "awaiting_acceptance")
                    .await
            }
            "expire_contract_payment" => {
                handle_expire_contract_offer(pool, ws_broker, &job.target_id, "pending_funding")
                    .await
            }
            "dispute_sla_reminder" => handle_dispute_sla(pool, &job.target_id).await,
            "purge_user_s3_objects" => handle_purge_user_s3_objects(s3, &job.target_id).await,
            other => Err(format!("Unknown job_type: {other}")),
        };

        match outcome {
            Ok(_) => {
                let _ = sqlx::query(
                    "UPDATE scheduled_jobs SET status = 'completed', updated_at = NOW() WHERE id = $1",
                )
                .bind(job.id)
                .execute(pool)
                .await;
            }
            Err(err_msg) => {
                tracing::warn!(job_id = %job.id, job_type = %job.job_type, error = %err_msg, "Scheduled job failed");
                let _ = sqlx::query(
                    "UPDATE scheduled_jobs SET status = 'failed', last_error = $1, updated_at = NOW() WHERE id = $2",
                )
                .bind(&err_msg)
                .bind(job.id)
                .execute(pool)
                .await;
            }
        }
    }

    Ok(count)
}

async fn handle_purge_user_s3_objects(s3: &S3Storage, user_id: &str) -> Result<(), String> {
    let kyc_deleted = s3
        .delete_prefix(&format!("kyc/{user_id}/"))
        .await
        .map_err(|e| e.to_string())?;
    let avatar_deleted = s3
        .delete_prefix(&format!("avatars/{user_id}/"))
        .await
        .map_err(|e| e.to_string())?;
    tracing::info!(
        user_id,
        kyc_deleted,
        avatar_deleted,
        "Purged user S3 PII objects for UU PDP erasure"
    );
    Ok(())
}

/// Reconciles stale `pending` Midtrans `payment_intents` (>24h old) outside DB locks
/// using exponential backoff with full jitter + circuit breaker.
pub async fn reconcile_stale_pending_payments(
    pool: &PgPool,
    payments: &PaymentRegistry,
) -> Result<usize, String> {
    let Some(ref mt) = payments.midtrans else {
        return Ok(0);
    };

    #[derive(FromRow)]
    struct StaleIntent {
        id: String,
        user_id: String,
        amount_minor: i64,
    }

    let stale: Vec<StaleIntent> = sqlx::query_as(
        r#"
        SELECT id, user_id, amount_minor
        FROM payment_intents
        WHERE status = 'pending'
          AND provider LIKE 'midtrans%'
          AND COALESCE(expires_at, created_at + INTERVAL '24 hours') <= NOW()
          AND reconcile_attempts < 12
        ORDER BY created_at ASC, id ASC
        LIMIT 20
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;

    let mut processed = 0usize;
    for item in stale {
        let status_res = execute_with_full_jitter_backoff(&payments.circuit_breaker, 3, || {
            let mt_ref = mt.clone();
            let oid = item.id.clone();
            async move { mt_ref.check_status_classified(&oid).await }
        })
        .await;

        let mut tx = begin_financial_tx(pool).await.map_err(|e| e.to_string())?;
        let current_status: Option<String> =
            sqlx::query_scalar("SELECT status FROM payment_intents WHERE id = $1 FOR UPDATE")
                .bind(&item.id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;

        if current_status.as_deref() != Some("pending") {
            tx.commit().await.map_err(|e| e.to_string())?;
            continue;
        }

        match status_res {
            Ok(remote) => {
                let is_settled = remote.transaction_status == "settlement"
                    || (remote.transaction_status == "capture"
                        && remote.fraud_status.as_deref().unwrap_or("accept") == "accept");
                if is_settled {
                    let amount_matches = remote.order_id == item.id
                        && remote.gross_amount_minor == Some(item.amount_minor);
                    if !amount_matches {
                        sqlx::query(
                            "UPDATE payment_intents SET last_reconciled_at = NOW(), reconcile_attempts = reconcile_attempts + 1 WHERE id = $1",
                        )
                        .bind(&item.id)
                        .execute(&mut *tx)
                        .await
                        .map_err(|e| e.to_string())?;
                        append_audit_log(
                            &mut tx,
                            AuditLogInput {
                                actor_user_id: Some(&item.user_id),
                                actor_role: Some("system_reconciler"),
                                entity_type: "payment",
                                entity_id: &item.id,
                                action: "PAYMENT_RECONCILE_AMOUNT_MISMATCH",
                                before_state: Some(json!({ "expectedMinor": item.amount_minor })),
                                after_state: json!({
                                    "remoteOrderId": remote.order_id,
                                    "remoteGrossMinor": remote.gross_amount_minor,
                                }),
                            },
                        )
                        .await
                        .map_err(|e| e.to_string())?;
                    } else {
                        settle_payment_intent_tx(
                            &mut tx,
                            &item.id,
                            remote.provider_transaction_id.as_deref(),
                            remote.payment_type.as_deref(),
                            None,
                        )
                        .await
                        .map_err(|e| e.to_string())?;
                    }
                } else if matches!(
                    remote.transaction_status.as_str(),
                    "expire" | "cancel" | "deny" | "failure"
                ) {
                    let next = if remote.transaction_status == "expire" {
                        "expired"
                    } else {
                        "failed"
                    };
                    sqlx::query(
                        "UPDATE payment_intents SET status = $1, last_reconciled_at = NOW(), reconcile_attempts = reconcile_attempts + 1, updated_at = NOW() WHERE id = $2",
                    )
                    .bind(next)
                    .bind(&item.id)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;
                } else {
                    sqlx::query(
                        "UPDATE payment_intents SET last_reconciled_at = NOW(), reconcile_attempts = reconcile_attempts + 1 WHERE id = $1",
                    )
                    .bind(&item.id)
                    .execute(&mut *tx)
                    .await
                    .map_err(|e| e.to_string())?;
                }
                processed += 1;
            }
            Err(RetryableError::NotFound404) => {
                sqlx::query(
                    "UPDATE payment_intents SET status = 'expired', last_reconciled_at = NOW(), reconcile_attempts = reconcile_attempts + 1, updated_at = NOW() WHERE id = $1",
                )
                .bind(&item.id)
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
                append_audit_log(
                    &mut tx,
                    AuditLogInput {
                        actor_user_id: Some(&item.user_id),
                        actor_role: Some("system_reconciler"),
                        entity_type: "payment",
                        entity_id: &item.id,
                        action: "PAYMENT_EXPIRED_RECONCILE_404",
                        before_state: Some(json!({ "status": "pending" })),
                        after_state: json!({ "status": "expired" }),
                    },
                )
                .await
                .map_err(|e| e.to_string())?;
                processed += 1;
            }
            Err(RetryableError::Transient(_))
            | Err(RetryableError::CircuitOpen)
            | Err(RetryableError::Permanent(_)) => {
                sqlx::query(
                    "UPDATE payment_intents SET last_reconciled_at = NOW(), reconcile_attempts = reconcile_attempts + 1 WHERE id = $1",
                )
                .bind(&item.id)
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
            }
        }
        tx.commit().await.map_err(|e| e.to_string())?;
    }

    Ok(processed)
}

async fn handle_auto_release(
    pool: &PgPool,
    ws_broker: &Arc<dyn WsEventBroker>,
    cipher: &PiiCipher,
    payments: &PaymentRegistry,
    config: &AppConfig,
    contract_id: &str,
) -> Result<(), String> {
    let mut tx = begin_financial_tx(pool).await.map_err(|e| e.to_string())?;
    let row: Option<(String, Option<chrono::DateTime<chrono::Utc>>)> = sqlx::query_as(
        "SELECT escrow_status, review_deadline_at FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(contract_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let Some((status, review_deadline_at)) = row else {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    };

    if status != "deliverable_submitted"
        || !review_deadline_at.is_some_and(|d| d <= chrono::Utc::now())
    {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    let compliance = ReleaseComplianceOptions {
        enable_pmk37_pph22: config.enable_pmk37_pph22,
        is_pkp_ppn_enabled: config.is_pkp_ppn_enabled,
        direct_payout_mode: config.direct_payout_mode,
        payout_provider_name: payments.payout.provider_name(),
        payout_is_sandbox: payments.payout.is_sandbox(),
    };

    let (cert, _badge, msg_opt, conv_id, queued_ledger_opt) =
        execute_escrow_release_tx(&mut tx, contract_id, None, "system_scheduler", compliance)
            .await
            .map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())?;

    if let Some(ref ledger_id) = queued_ledger_opt {
        if let Err(err) = dispatch_queued_payout(pool, cipher, &payments.payout, ledger_id).await {
            tracing::warn!(ledger_id = %ledger_id, error = %err, "Queued direct payout dispatch warning");
        }
    }

    if let Some(msg) = msg_opt {
        if let Ok(contract) = fetch_contract_by_id(pool, contract_id).await {
            let payload = json!({
                "type": "message:created",
                "message": msg,
                "contract": contract,
                "certificate": cert,
            });
            ws_broker
                .broadcast_room(&conv_id, payload.to_string())
                .await;
        }
    }
    Ok(())
}

async fn handle_auto_release_reminder(
    pool: &PgPool,
    ws_broker: &Arc<dyn WsEventBroker>,
    contract_id: &str,
    hours_elapsed: i32,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT escrow_status, title FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(contract_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let Some((status, title)) = row else {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    };
    if status != "deliverable_submitted" {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    let now = chrono::Utc::now();
    if hours_elapsed == 24 {
        sqlx::query("UPDATE escrow_contracts SET review_reminder_24h_sent_at = $1 WHERE id = $2")
            .bind(now)
            .bind(contract_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
    } else {
        sqlx::query("UPDATE escrow_contracts SET review_reminder_60h_sent_at = $1 WHERE id = $2")
            .bind(now)
            .bind(contract_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
    }

    let conv_opt: Option<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(contract_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

    let mut broadcast: Option<(String, crate::presentation::dto::ChatMessage)> = None;
    if let Some(conv_id) = conv_opt {
        let remaining_h = (72 - hours_elapsed).max(1);
        let body = format!(
            "[PENGINGAT TINJAUAN {remaining_h} JAM] Hasil kerja untuk \"{title}\" menunggu peninjauan UMKM. Anda berhak menyetujui, meminta revisi, atau mengajukan sengketa (ODR) sebelum jendela otomatis 72 jam berakhir. Catatan hak pengaduan cacat tersembunyi tetap tersedia."
        );
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'TIMU', $3, $4)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind(&body)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        let preview: String = body.chars().take(120).collect();
        sqlx::query(
            "UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3",
        )
        .bind(&preview)
        .bind(now)
        .bind(&conv_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        broadcast = Some((
            conv_id,
            crate::presentation::dto::ChatMessage {
                id: msg_id,
                conversation_id: String::new(),
                sender_id: "system".to_string(),
                sender_name: "TIMU".to_string(),
                body,
                attachment_url: None,
                shared_contact_payload: None,
                read_at: None,
                created_at: now.to_rfc3339(),
            },
        ));
    }

    tx.commit().await.map_err(|e| e.to_string())?;

    if let Some((cid, mut msg)) = broadcast {
        msg.conversation_id = cid.clone();
        let payload = json!({
            "type": "message:created",
            "message": msg,
        });
        ws_broker.broadcast_room(&cid, payload.to_string()).await;
    }

    Ok(())
}

async fn handle_auto_refund_unlock(pool: &PgPool, unlock_id: &str) -> Result<(), String> {
    #[derive(FromRow)]
    struct UnlockRow {
        id: String,
        employer_id: String,
        talent_id: String,
        tokens_spent: i32,
        talent_replied: bool,
        refunded_at: Option<chrono::DateTime<chrono::Utc>>,
    }

    let mut tx = begin_financial_tx(pool).await.map_err(|e| e.to_string())?;
    let row: Option<UnlockRow> = sqlx::query_as(
        "SELECT id, employer_id, talent_id, tokens_spent, talent_replied, refunded_at FROM talent_unlocks WHERE id = $1 FOR UPDATE",
    )
    .bind(unlock_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let Some(u) = row else {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    };

    if u.talent_replied || u.refunded_at.is_some() {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    sqlx::query("UPDATE talent_unlocks SET refunded_at = NOW() WHERE id = $1")
        .bind(&u.id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

    sqlx::query(
        "UPDATE employer_profiles SET token_balance = token_balance + $1 WHERE user_id = $2",
    )
    .bind(u.tokens_spent)
    .bind(&u.employer_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let ledger_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
    sqlx::query(
        "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(&ledger_id)
    .bind(&u.employer_id)
    .bind(u.tokens_spent)
    .bind("Auto-Refund 2x24 jam (Talenta belum membalas)")
    .bind(&u.talent_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: None,
            actor_role: Some("system_scheduler"),
            entity_type: "talent_unlock",
            entity_id: &u.id,
            action: "AUTO_REFUND_UNLOCK_48H",
            before_state: Some(json!({ "talentReplied": false })),
            after_state: json!({ "refundedTokens": u.tokens_spent, "employerId": u.employer_id }),
        },
    )
    .await
    .map_err(|e| e.to_string())?;

    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(())
}

async fn handle_auto_refund_project(pool: &PgPool, opp_id: &str) -> Result<(), String> {
    #[derive(FromRow)]
    struct OppRow {
        id: String,
        employer_id: String,
        title: String,
        status: String,
        quota_filled: i32,
        publish_token_cost: i32,
        escrow_funded_minor: Option<i64>,
    }

    let mut tx = begin_financial_tx(pool).await.map_err(|e| e.to_string())?;
    let row: Option<OppRow> = sqlx::query_as(
        "SELECT id, employer_id, title, status, quota_filled, publish_token_cost, escrow_funded_minor FROM opportunities WHERE id = $1 FOR UPDATE",
    )
    .bind(opp_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let Some(opp) = row else {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    };

    if opp.status != "open" || opp.quota_filled > 0 {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    let app_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM applications WHERE opportunity_id = $1")
            .bind(&opp.id)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

    if app_count > 0 {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    sqlx::query("UPDATE opportunities SET status = 'closed', updated_at = NOW() WHERE id = $1")
        .bind(&opp.id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

    sqlx::query(
        "UPDATE employer_profiles SET token_balance = token_balance + $1 WHERE user_id = $2",
    )
    .bind(opp.publish_token_cost)
    .bind(&opp.employer_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let ledger_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
    sqlx::query(
        "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(&ledger_id)
    .bind(&opp.employer_id)
    .bind(opp.publish_token_cost)
    .bind(format!("Auto-Refund Proyek 7 Hari Kerja: {}", opp.title))
    .bind(&opp.id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: None,
            actor_role: Some("system_scheduler"),
            entity_type: "opportunity",
            entity_id: &opp.id,
            action: "AUTO_REFUND_OPEN_PROJECT_7D",
            before_state: Some(json!({ "status": "open", "quotaFilled": 0 })),
            after_state: json!({
                "status": "closed",
                "refundedTokens": opp.publish_token_cost,
                "refundedEscrowMinor": opp.escrow_funded_minor.unwrap_or(0)
            }),
        },
    )
    .await
    .map_err(|e| e.to_string())?;

    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(())
}

async fn handle_expire_contract_offer(
    pool: &PgPool,
    ws_broker: &Arc<dyn WsEventBroker>,
    contract_id: &str,
    expected_status: &str,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT escrow_status, title FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(contract_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let Some((status, title)) = row else {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    };

    // Each job carries the phase it was scheduled for, so an in-flight offer
    // expiry can never cancel a contract the talent has just accepted.
    if status.as_str() != expected_status {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    let now = chrono::Utc::now();
    sqlx::query(
        "UPDATE escrow_contracts SET escrow_status = 'cancelled', updated_at = $2 WHERE id = $1 AND escrow_status = $3",
    )
    .bind(contract_id)
    .bind(now)
    .bind(expected_status)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    // Expire any live checkout so a late provider settlement is rejected instead
    // of being recorded against a cancelled contract. SKIP LOCKED avoids a
    // deadlock with an in-flight settlement that already holds the intent row.
    sqlx::query(
        r#"
        UPDATE payment_intents
        SET status = 'expired', updated_at = NOW()
        WHERE purpose = 'escrow_contract'
          AND reference_id = $1
          AND status = 'pending'
          AND id IN (
              SELECT id FROM payment_intents
              WHERE purpose = 'escrow_contract'
                AND reference_id = $1
                AND status = 'pending'
              FOR UPDATE SKIP LOCKED
          )
        "#,
    )
    .bind(contract_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let body = if expected_status == "awaiting_acceptance" {
        format!(
            "Offer \"{}\" kedaluwarsa karena belum dijawab dalam 7 hari. Tidak ada dana yang ditarik.",
            title.trim()
        )
    } else {
        format!(
            "Batas waktu pembayaran Escrow untuk \"{}\" berakhir. Kontrak dibatalkan tanpa penarikan dana.",
            title.trim()
        )
    };

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: None,
            actor_role: Some("system_scheduler"),
            entity_type: "escrow_contract",
            entity_id: contract_id,
            action: "EXPIRE_CONTRACT_OFFER",
            before_state: Some(json!({ "escrowStatus": status })),
            after_state: json!({ "escrowStatus": "cancelled" }),
        },
    )
    .await
    .map_err(|e| e.to_string())?;

    let conv_id: Option<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(contract_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

    let mut broadcast_msg_id: Option<String> = None;
    if let Some(cid) = conv_id.as_deref() {
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'TIMU', $3, $4)",
        )
        .bind(&msg_id)
        .bind(cid)
        .bind(&body)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        let preview: String = body.chars().take(120).collect();
        sqlx::query(
            "UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3",
        )
        .bind(&preview)
        .bind(now)
        .bind(cid)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        broadcast_msg_id = Some(msg_id);
    }

    tx.commit().await.map_err(|e| e.to_string())?;

    if let (Some(cid), Some(msg_id)) = (conv_id, broadcast_msg_id) {
        if let Ok(contract) = fetch_contract_by_id(pool, contract_id).await {
            let payload = json!({
                "type": "message:created",
                "message": {
                    "id": msg_id,
                    "conversationId": cid.clone(),
                    "senderId": "system",
                    "senderName": "TIMU",
                    "body": body,
                    "createdAt": now.to_rfc3339(),
                },
                "contract": contract,
            });
            ws_broker.broadcast_room(&cid, payload.to_string()).await;
        }
    }

    Ok(())
}

async fn handle_dispute_sla(pool: &PgPool, contract_id: &str) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: None,
            actor_role: Some("system_scheduler"),
            entity_type: "dispute",
            entity_id: contract_id,
            action: "DISPUTE_SLA_72H_REMINDER",
            before_state: None,
            after_state: json!({ "priority": "cs_escalation" }),
        },
    )
    .await
    .map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(())
}
