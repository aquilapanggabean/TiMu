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
    db::{
        audit_repo::{append_audit_log, AuditLogInput},
        begin_financial_tx,
        repositories::{execute_escrow_release_tx, fetch_contract_by_id, settle_payment_intent_tx},
    },
    payment::{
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

            if let Err(err) = process_due_jobs(&pool, &ws_broker, &s3).await {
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
            "auto_release_escrow" => handle_auto_release(pool, ws_broker, &job.target_id).await,
            "auto_refund_unlock_token" => handle_auto_refund_unlock(pool, &job.target_id).await,
            "auto_refund_open_project" => handle_auto_refund_project(pool, &job.target_id).await,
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
    }

    let stale: Vec<StaleIntent> = sqlx::query_as(
        r#"
        SELECT id, user_id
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
                    settle_payment_intent_tx(
                        &mut tx,
                        &item.id,
                        remote.provider_transaction_id.as_deref(),
                        remote.payment_type.as_deref(),
                        None,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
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
    contract_id: &str,
) -> Result<(), String> {
    let mut tx = begin_financial_tx(pool).await.map_err(|e| e.to_string())?;
    let status: Option<String> =
        sqlx::query_scalar("SELECT escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE")
            .bind(contract_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

    if status.as_deref() != Some("deliverable_submitted") {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    let (cert, _badge, msg_opt, conv_id) =
        execute_escrow_release_tx(&mut tx, contract_id, None, "system_scheduler")
            .await
            .map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())?;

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
