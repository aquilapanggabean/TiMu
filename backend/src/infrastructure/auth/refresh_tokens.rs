use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::{DateTime, Duration, Utc};
use rand::RngCore;
use sha2::{Digest, Sha256};
use sqlx::{FromRow, Postgres, Transaction};
use uuid::Uuid;

use crate::error::AppError;
use crate::infrastructure::db::audit_repo::{append_audit_log, AuditLogInput};

pub const REFRESH_SLIDING_DAYS: i64 = 1;
pub const REFRESH_ABSOLUTE_MAX_DAYS: i64 = 30;

async fn lock_user_auth_tx(
    tx: &mut Transaction<'_, Postgres>,
    user_id: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
        .bind(format!("auth_rt:{user_id}"))
        .execute(&mut **tx)
        .await?;
    Ok(())
}

pub fn generate_opaque_refresh_token() -> (String, String) {
    let mut raw = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut raw);
    let token = URL_SAFE_NO_PAD.encode(raw);
    let hash = hash_refresh_token(&token);
    (token, hash)
}

pub fn hash_refresh_token(raw_token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw_token.as_bytes());
    hex::encode(hasher.finalize())
}

#[derive(FromRow)]
struct RefreshTokenRow {
    id: Uuid,
    user_id: String,
    family_id: Uuid,
    expires_at: DateTime<Utc>,
    absolute_expires_at: DateTime<Utc>,
    rotated_at: Option<DateTime<Utc>>,
    revoked_at: Option<DateTime<Utc>>,
}

pub async fn issue_refresh_token_tx(
    tx: &mut Transaction<'_, Postgres>,
    user_id: &str,
    ua_hash: Option<&str>,
    ip_prefix: Option<&str>,
) -> Result<(String, Uuid), AppError> {
    lock_user_auth_tx(tx, user_id).await?;
    let (raw, token_hash) = generate_opaque_refresh_token();
    let id = Uuid::new_v4();
    let family_id = Uuid::new_v4();
    let now = Utc::now();
    let expires_at = now + Duration::days(REFRESH_SLIDING_DAYS);
    let absolute_expires_at = now + Duration::days(REFRESH_ABSOLUTE_MAX_DAYS);

    sqlx::query(
        r#"
        INSERT INTO refresh_tokens (
            id, user_id, family_id, token_hash, expires_at,
            absolute_expires_at, user_agent_hash, ip_prefix
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        "#,
    )
    .bind(id)
    .bind(user_id)
    .bind(family_id)
    .bind(&token_hash)
    .bind(expires_at)
    .bind(absolute_expires_at)
    .bind(ua_hash)
    .bind(ip_prefix)
    .execute(&mut **tx)
    .await?;

    Ok((raw, family_id))
}

/// Rotates a refresh token inside an atomic transaction (`FOR UPDATE`).
/// Returns `(user_id, new_raw_token, family_id, token_version)`.
pub async fn rotate_refresh_token_tx(
    tx: &mut Transaction<'_, Postgres>,
    raw_cookie_token: &str,
    ua_hash: Option<&str>,
    ip_prefix: Option<&str>,
) -> Result<(String, String, Uuid, i32), AppError> {
    let token_hash = hash_refresh_token(raw_cookie_token);
    let owner_uid: String =
        sqlx::query_scalar("SELECT user_id FROM refresh_tokens WHERE token_hash = $1")
            .bind(&token_hash)
            .fetch_optional(&mut **tx)
            .await?
            .ok_or_else(|| AppError::unauthorized("Sesi refresh tidak valid."))?;

    lock_user_auth_tx(tx, &owner_uid).await?;

    let row: RefreshTokenRow = sqlx::query_as(
        r#"
        SELECT id, user_id, family_id, expires_at, absolute_expires_at, rotated_at, revoked_at
        FROM refresh_tokens
        WHERE token_hash = $1
        FOR UPDATE
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(|| AppError::unauthorized("Sesi refresh tidak valid."))?;

    let now = Utc::now();

    if row.revoked_at.is_some() {
        revoke_family_tx(tx, row.family_id, &row.user_id, "reuse_after_revoke").await?;
        return Err(AppError::unauthorized(
            "Terdeteksi penggunaan ulang sesi tidak sah. Silakan masuk kembali.",
        ));
    }

    if row.rotated_at.is_some() {
        revoke_family_tx(tx, row.family_id, &row.user_id, "reuse_detected").await?;
        return Err(AppError::unauthorized(
            "Aktivitas sesi mencurigakan terdeteksi. Seluruh sesi perangkat ini telah dicabut.",
        ));
    }

    if now >= row.expires_at || now >= row.absolute_expires_at {
        sqlx::query(
            "UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = 'expired' WHERE id = $1",
        )
        .bind(row.id)
        .execute(&mut **tx)
        .await?;
        return Err(AppError::unauthorized(
            "Sesi telah berakhir. Silakan masuk kembali.",
        ));
    }

    let token_version: i32 =
        sqlx::query_scalar("SELECT token_version FROM users WHERE id = $1 AND erased_at IS NULL")
            .bind(&row.user_id)
            .fetch_optional(&mut **tx)
            .await?
            .ok_or_else(|| AppError::unauthorized("Akun tidak aktif."))?;

    let (new_raw, new_hash) = generate_opaque_refresh_token();
    let new_id = Uuid::new_v4();
    let next_expires = (now + Duration::days(REFRESH_SLIDING_DAYS)).min(row.absolute_expires_at);

    sqlx::query(
        r#"
        INSERT INTO refresh_tokens (
            id, user_id, family_id, token_hash, expires_at,
            absolute_expires_at, user_agent_hash, ip_prefix
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        "#,
    )
    .bind(new_id)
    .bind(&row.user_id)
    .bind(row.family_id)
    .bind(&new_hash)
    .bind(next_expires)
    .bind(row.absolute_expires_at)
    .bind(ua_hash)
    .bind(ip_prefix)
    .execute(&mut **tx)
    .await?;

    sqlx::query("UPDATE refresh_tokens SET rotated_at = $1, replaced_by_id = $2 WHERE id = $3")
        .bind(now)
        .bind(new_id)
        .bind(row.id)
        .execute(&mut **tx)
        .await?;

    Ok((row.user_id, new_raw, row.family_id, token_version))
}

pub async fn revoke_single_token_family_tx(
    tx: &mut Transaction<'_, Postgres>,
    raw_cookie_token: &str,
    expected_user_id: Option<&str>,
    reason: &str,
) -> Result<(), AppError> {
    let token_hash = hash_refresh_token(raw_cookie_token);
    let owner_uid: Option<String> =
        sqlx::query_scalar("SELECT user_id FROM refresh_tokens WHERE token_hash = $1")
            .bind(&token_hash)
            .fetch_optional(&mut **tx)
            .await?;
    if let Some(ref uid) = owner_uid {
        lock_user_auth_tx(tx, uid).await?;
    }
    let found: Option<(Uuid, String)> = sqlx::query_as(
        "SELECT family_id, user_id FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE",
    )
    .bind(&token_hash)
    .fetch_optional(&mut **tx)
    .await?;
    if let Some((family_id, owner_id)) = found {
        if let Some(uid) = expected_user_id {
            if uid != owner_id {
                return Err(AppError::forbidden("Token sesi bukan milik akun ini."));
            }
        }
        sqlx::query(
            "UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = $1 WHERE family_id = $2 AND revoked_at IS NULL",
        )
        .bind(reason)
        .bind(family_id)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

pub async fn revoke_family_tx(
    tx: &mut Transaction<'_, Postgres>,
    family_id: Uuid,
    user_id: &str,
    reason: &str,
) -> Result<(), AppError> {
    lock_user_auth_tx(tx, user_id).await?;
    sqlx::query(
        "UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = $1 WHERE family_id = $2 AND revoked_at IS NULL",
    )
    .bind(reason)
    .bind(family_id)
    .execute(&mut **tx)
    .await?;

    append_audit_log(
        tx,
        AuditLogInput {
            actor_user_id: Some(user_id),
            actor_role: Some("security_guard"),
            entity_type: "auth_session",
            entity_id: &family_id.to_string(),
            action: "REFRESH_FAMILY_REVOKED",
            before_state: None,
            after_state: serde_json::json!({ "reason": reason }),
        },
    )
    .await?;
    Ok(())
}

/// Revokes every active session and bumps `users.token_version` so even short-lived JWTs invalidate immediately.
pub async fn revoke_all_user_sessions_tx(
    tx: &mut Transaction<'_, Postgres>,
    user_id: &str,
    reason: &str,
) -> Result<(), AppError> {
    lock_user_auth_tx(tx, user_id).await?;
    sqlx::query(
        "UPDATE users SET token_version = token_version + 1, updated_at = NOW() WHERE id = $1",
    )
    .bind(user_id)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = $1 WHERE user_id = $2 AND revoked_at IS NULL",
    )
    .bind(reason)
    .bind(user_id)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_opaque_refresh_token_and_hash() {
        let (tok1, hash1) = generate_opaque_refresh_token();
        let (tok2, hash2) = generate_opaque_refresh_token();
        assert_ne!(tok1, tok2);
        assert_ne!(hash1, hash2);
        assert_eq!(hash1.len(), 64);
        assert_eq!(hash_refresh_token(&tok1), hash1);
    }
}
