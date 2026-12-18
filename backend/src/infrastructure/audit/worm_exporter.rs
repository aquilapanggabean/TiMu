use aws_sdk_s3::{
    primitives::{ByteStream, DateTime as AwsDateTime},
    types::{ChecksumAlgorithm, ObjectLockMode},
    Client as S3Client,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use chrono::{Duration, Utc};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, PgPool};
use std::collections::HashMap;
use uuid::Uuid;

use crate::infrastructure::db::audit_repo::compute_audit_entry_hash;

#[derive(Debug, FromRow)]
struct AuditRowForVerify {
    seq_id: i64,
    event_id: Uuid,
    entity_type: String,
    entity_id: String,
    action: String,
    after_state: Value,
    prev_hash: String,
    entry_hash: String,
    occurred_at_wib: String,
    chain_key: String,
}

/// Verifies integrity of `audit_logs` hash-chains after `after_seq`.
/// Returns `(max_seq_verified, verified_row_count, ndjson_bytes)`.
pub async fn verify_audit_chain_since(
    pool: &PgPool,
    after_seq: i64,
) -> Result<(i64, usize, Vec<u8>), String> {
    let prev_heads: Vec<(String, String)> = sqlx::query_as(
        r#"
        SELECT DISTINCT ON (chain_key) chain_key, entry_hash
        FROM audit_logs
        WHERE seq_id <= $1
        ORDER BY chain_key, seq_id DESC
        "#,
    )
    .bind(after_seq)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    let mut expected_prev: HashMap<String, String> = prev_heads.into_iter().collect();

    let rows: Vec<AuditRowForVerify> = sqlx::query_as(
        r#"
        SELECT seq_id, event_id, entity_type, entity_id, action,
               after_state, prev_hash, entry_hash, occurred_at_wib, chain_key
        FROM audit_logs
        WHERE seq_id > $1
        ORDER BY seq_id ASC
        LIMIT 50000
        "#,
    )
    .bind(after_seq)
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;

    if rows.is_empty() {
        return Ok((after_seq, 0, Vec::new()));
    }

    let mut ndjson = Vec::with_capacity(rows.len() * 256);
    let mut max_seq = after_seq;

    for r in &rows {
        let default_genesis = if r.chain_key == "global" {
            "GENESIS".to_string()
        } else {
            format!("GENESIS:{}", r.chain_key)
        };
        let expected_prev_hash = expected_prev
            .get(&r.chain_key)
            .cloned()
            .unwrap_or(default_genesis);

        if r.prev_hash != expected_prev_hash {
            tracing::error!(
                seq_id = r.seq_id,
                chain_key = %r.chain_key,
                "AUDIT CHAIN BROKEN: prev_hash mismatch"
            );
            return Err(format!(
                "TAMPER_DETECTED at seq_id={} (prev_hash mismatch)",
                r.seq_id
            ));
        }

        let recomputed = compute_audit_entry_hash(
            &r.event_id,
            &r.entity_type,
            &r.entity_id,
            &r.action,
            &r.after_state,
            &r.prev_hash,
            &r.occurred_at_wib,
        );
        if recomputed != r.entry_hash {
            tracing::error!(seq_id = r.seq_id, "AUDIT CHAIN BROKEN: entry_hash mismatch");
            return Err(format!(
                "TAMPER_DETECTED at seq_id={} (entry_hash mismatch)",
                r.seq_id
            ));
        }

        expected_prev.insert(r.chain_key.clone(), r.entry_hash.clone());
        max_seq = r.seq_id;

        let line = json!({
            "seqId": r.seq_id,
            "eventId": r.event_id,
            "chainKey": r.chain_key,
            "entityType": r.entity_type,
            "entityId": r.entity_id,
            "action": r.action,
            "afterState": r.after_state,
            "prevHash": r.prev_hash,
            "entryHash": r.entry_hash,
            "occurredAtWib": r.occurred_at_wib
        });
        ndjson.extend_from_slice(line.to_string().as_bytes());
        ndjson.push(b'\n');
    }

    Ok((max_seq, rows.len(), ndjson))
}

/// Runs verification and, when an AWS S3 Object Lock COMPLIANCE bucket is configured,
/// exports verified NDJSON batches and stores a checkpoint in `audit_worm_checkpoints`.
pub async fn verify_and_export_audit_worm(
    pool: &PgPool,
    worm_s3: Option<(&S3Client, &str)>,
    retention_days: i64,
) -> Result<i64, String> {
    let last_seq: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(last_seq_id), 0) FROM audit_worm_checkpoints WHERE status = 'verified'",
    )
    .fetch_one(pool)
    .await
    .map_err(|e| e.to_string())?;

    let (max_seq, row_count, ndjson) = verify_audit_chain_since(pool, last_seq).await?;
    if row_count == 0 {
        return Ok(last_seq);
    }

    let Some((client, worm_bucket)) = worm_s3 else {
        return Ok(max_seq);
    };

    let checksum_b64 = STANDARD.encode(Sha256::digest(&ndjson));
    let date_prefix = Utc::now().format("%Y/%m/%d").to_string();
    let s3_key = format!(
        "audit-worm/{date_prefix}/audit_{}_{}.ndjson",
        last_seq + 1,
        max_seq
    );
    let retain_until =
        AwsDateTime::from_secs((Utc::now() + Duration::days(retention_days)).timestamp());

    client
        .put_object()
        .bucket(worm_bucket)
        .key(&s3_key)
        .content_type("application/x-ndjson")
        .checksum_algorithm(ChecksumAlgorithm::Sha256)
        .checksum_sha256(&checksum_b64)
        .object_lock_mode(ObjectLockMode::Compliance)
        .object_lock_retain_until_date(retain_until)
        .body(ByteStream::from(ndjson))
        .send()
        .await
        .map_err(|e| format!("WORM S3 put_object failed: {e}"))?;

    sqlx::query(
        r#"
        INSERT INTO audit_worm_checkpoints (
            id, first_seq_id, last_seq_id, row_count, s3_key, payload_sha256_b64, status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'verified')
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(last_seq + 1)
    .bind(max_seq)
    .bind(row_count as i64)
    .bind(&s3_key)
    .bind(&checksum_b64)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    Ok(max_seq)
}
