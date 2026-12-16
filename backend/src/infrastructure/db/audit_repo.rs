use chrono::{DateTime, Utc};
use chrono_tz::Asia::Jakarta;
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{Postgres, Transaction};
use uuid::Uuid;

use crate::error::AppError;

pub struct AuditLogInput<'a> {
    pub actor_user_id: Option<&'a str>,
    pub actor_role: Option<&'a str>,
    pub entity_type: &'a str,
    pub entity_id: &'a str,
    pub action: &'a str,
    pub before_state: Option<Value>,
    pub after_state: Value,
}

pub struct AuditLogReceipt {
    pub event_id: Uuid,
    pub entry_hash: String,
    pub occurred_at_wib: String,
}

pub fn format_wib_timestamp(utc: DateTime<Utc>) -> String {
    utc.with_timezone(&Jakarta).to_rfc3339()
}

pub fn compute_audit_entry_hash(
    event_id: &Uuid,
    entity_type: &str,
    entity_id: &str,
    action: &str,
    after_state: &Value,
    prev_hash: &str,
    occurred_at_wib: &str,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(event_id.to_string().as_bytes());
    hasher.update(b"|");
    hasher.update(entity_type.as_bytes());
    hasher.update(b"|");
    hasher.update(entity_id.as_bytes());
    hasher.update(b"|");
    hasher.update(action.as_bytes());
    hasher.update(b"|");
    hasher.update(after_state.to_string().as_bytes());
    hasher.update(b"|");
    hasher.update(prev_hash.as_bytes());
    hasher.update(b"|");
    hasher.update(occurred_at_wib.as_bytes());
    hex::encode(hasher.finalize())
}

/// Appends an immutable, tamper-evident audit entry within an active PostgreSQL transaction.
/// Partitions the 64-bit advisory lock and hash-chain per `chain_key = entity_type` (`hashtextextended`),
/// eliminating global write serialization bottlenecks while staying PgBouncer transaction-mode safe.
pub async fn append_audit_log(
    tx: &mut Transaction<'_, Postgres>,
    input: AuditLogInput<'_>,
) -> Result<AuditLogReceipt, AppError> {
    let chain_key = input.entity_type;

    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("timu:audit:{chain_key}"))
        .execute(&mut **tx)
        .await?;

    let prev_hash: String = sqlx::query_scalar(
        "SELECT entry_hash FROM audit_logs WHERE chain_key = $1 ORDER BY seq_id DESC LIMIT 1",
    )
    .bind(chain_key)
    .fetch_optional(&mut **tx)
    .await?
    .unwrap_or_else(|| format!("GENESIS:{chain_key}"));

    let event_id = Uuid::new_v4();
    let now_utc = Utc::now();
    let occurred_at_wib = format_wib_timestamp(now_utc);
    let entry_hash = compute_audit_entry_hash(
        &event_id,
        input.entity_type,
        input.entity_id,
        input.action,
        &input.after_state,
        &prev_hash,
        &occurred_at_wib,
    );

    sqlx::query(
        r#"
        INSERT INTO audit_logs (
            event_id, actor_user_id, actor_role, entity_type, entity_id,
            action, before_state, after_state, prev_hash, entry_hash,
            occurred_at_utc, occurred_at_wib, chain_key
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        "#,
    )
    .bind(event_id)
    .bind(input.actor_user_id)
    .bind(input.actor_role)
    .bind(input.entity_type)
    .bind(input.entity_id)
    .bind(input.action)
    .bind(input.before_state)
    .bind(input.after_state)
    .bind(&prev_hash)
    .bind(&entry_hash)
    .bind(now_utc)
    .bind(&occurred_at_wib)
    .bind(chain_key)
    .execute(&mut **tx)
    .await?;

    Ok(AuditLogReceipt {
        event_id,
        entry_hash,
        occurred_at_wib,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_audit_hash_chain_and_wib_format() {
        let now = Utc::now();
        let wib = format_wib_timestamp(now);
        assert!(wib.ends_with("+07:00"));

        let id1 = Uuid::new_v4();
        let state1 = json!({"status": "open", "tokens": 5});
        let h1 = compute_audit_entry_hash(
            &id1,
            "opportunity",
            "opp_1",
            "CONFIRM_ESCROW",
            &state1,
            "GENESIS:opportunity",
            &wib,
        );
        assert_eq!(h1.len(), 64);

        let id2 = Uuid::new_v4();
        let state2 = json!({"status": "released", "netMinor": 270000});
        let h2 = compute_audit_entry_hash(
            &id2,
            "escrow_contract",
            "ctr_1",
            "ESCROW_RELEASE",
            &state2,
            &h1,
            &wib,
        );
        assert_ne!(h1, h2);

        // Tampering with after_state changes hash
        let tampered = compute_audit_entry_hash(
            &id2,
            "escrow_contract",
            "ctr_1",
            "ESCROW_RELEASE",
            &json!({"status": "released", "netMinor": 999999}),
            &h1,
            &wib,
        );
        assert_ne!(h2, tampered);
    }
}
