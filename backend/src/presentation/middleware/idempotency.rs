use axum::{
    body::{to_bytes, Body},
    extract::{Request, State},
    http::{HeaderName, HeaderValue, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
};
use chrono::{DateTime, Utc};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{FromRow, PgPool, Postgres, Transaction};

use crate::domain::validators::sanitize_session_key;
use crate::error::AppError;
use crate::presentation::state::AppState;

const MAX_IDEMPOTENCY_REQUEST_BODY: usize = 64 * 1024;
const MAX_IDEMPOTENCY_RESPONSE_BODY: usize = 64 * 1024;
const LEASE_SECS: i64 = 45;

#[derive(Debug, Clone)]
pub struct IdempotencyScope {
    pub actor_user_id: String,
    pub endpoint: String,
    pub idempotency_key: String,
}

#[derive(Debug, FromRow)]
struct IdempotencyRow {
    request_hash: String,
    status: String,
    response_status: Option<i32>,
    response_body: Option<Value>,
    lease_until: DateTime<Utc>,
}

fn is_valid_idempotency_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= 128 && key.bytes().all(|b| (0x21..=0x7e).contains(&b))
}

pub fn compute_request_hash(method: &str, path: &str, body: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(method.as_bytes());
    hasher.update(b"|");
    hasher.update(path.as_bytes());
    hasher.update(b"|");
    hasher.update(body);
    hex::encode(hasher.finalize())
}

fn resolve_actor_id(req: &Request, state: &AppState) -> Result<String, AppError> {
    if let Some(auth_header) = req
        .headers()
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
    {
        if let Some(token) = auth_header.strip_prefix("Bearer ").map(str::trim) {
            return state.decode_jwt_user_id(token).ok_or_else(|| {
                AppError::unauthorized("Token autentikasi tidak valid atau kedaluwarsa.")
            });
        }
    }
    if state.config.allow_demo_session {
        let raw = req
            .headers()
            .get("x-timu-session")
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("demo_default");
        let safe = sanitize_session_key(raw);
        return Ok(if safe == "demo_default" {
            "demo_user_1".to_string()
        } else if safe.starts_with("demo_") {
            safe
        } else {
            format!("demo_sess_{safe}")
        });
    }
    Err(AppError::unauthorized("Autentikasi diperlukan."))
}

/// Optional helper allowing DB-only handlers to commit idempotency completion inside the same ACID transaction.
pub async fn complete_idempotency_tx(
    tx: &mut Transaction<'_, Postgres>,
    scope: Option<&IdempotencyScope>,
    response_status: u16,
    response_body: &Value,
) -> Result<(), sqlx::Error> {
    let Some(s) = scope else {
        return Ok(());
    };
    let serialized_len = serde_json::to_vec(response_body)
        .map(|v| v.len())
        .unwrap_or(usize::MAX);
    if serialized_len <= MAX_IDEMPOTENCY_RESPONSE_BODY {
        sqlx::query(
            r#"
            UPDATE idempotency_keys
            SET status = 'completed', response_status = $1, response_body = $2, updated_at = NOW()
            WHERE actor_user_id = $3 AND endpoint = $4 AND idempotency_key = $5
              AND status = 'started'
            "#,
        )
        .bind(response_status as i32)
        .bind(response_body)
        .bind(&s.actor_user_id)
        .bind(&s.endpoint)
        .bind(&s.idempotency_key)
        .execute(&mut **tx)
        .await?;
    } else {
        sqlx::query(
            r#"
            UPDATE idempotency_keys
            SET status = 'completed_unreplayable', response_status = $1, response_body = NULL, updated_at = NOW()
            WHERE actor_user_id = $2 AND endpoint = $3 AND idempotency_key = $4
              AND status = 'started'
            "#,
        )
        .bind(response_status as i32)
        .bind(&s.actor_user_id)
        .bind(&s.endpoint)
        .bind(&s.idempotency_key)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

async fn mark_unreplayable(
    pool: &PgPool,
    actor_id: &str,
    endpoint: &str,
    raw_key: &str,
    status: StatusCode,
) {
    let _ = sqlx::query(
        r#"
        UPDATE idempotency_keys
        SET status = 'completed_unreplayable', response_status = $1, response_body = NULL, updated_at = NOW()
        WHERE actor_user_id = $2 AND endpoint = $3 AND idempotency_key = $4
          AND status = 'started'
        "#,
    )
    .bind(status.as_u16() as i32)
    .bind(actor_id)
    .bind(endpoint)
    .bind(raw_key)
    .execute(pool)
    .await;
}

pub async fn idempotency_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let raw_key = match req
        .headers()
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(k) => k.to_string(),
        None if state.config.strict_idempotency => {
            return AppError::BadRequest {
                code: "IDEMPOTENCY_KEY_REQUIRED",
                message: "Header Idempotency-Key wajib disertakan pada endpoint finansial."
                    .to_string(),
            }
            .into_response();
        }
        None => return next.run(req).await,
    };

    if !is_valid_idempotency_key(&raw_key) {
        return AppError::bad_request(
            "Header Idempotency-Key harus berupa string ASCII 1-128 karakter tanpa spasi.",
        )
        .into_response();
    }

    let actor_id = match resolve_actor_id(&req, &state) {
        Ok(id) => id,
        Err(err) => return err.into_response(),
    };

    let endpoint = format!("{} {}", req.method(), req.uri().path());
    let (parts, body) = req.into_parts();
    let body_bytes = match to_bytes(body, MAX_IDEMPOTENCY_REQUEST_BODY).await {
        Ok(b) => b,
        Err(_) => {
            return AppError::bad_request("Request body exceeds maximum allowed size.")
                .into_response()
        }
    };
    let req_hash = compute_request_hash(parts.method.as_str(), parts.uri.path(), &body_bytes);
    let mut rebuilt_req = Request::from_parts(parts, Body::from(body_bytes));
    rebuilt_req.extensions_mut().insert(IdempotencyScope {
        actor_user_id: actor_id.clone(),
        endpoint: endpoint.clone(),
        idempotency_key: raw_key.clone(),
    });

    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(e) => return AppError::from(e).into_response(),
    };

    // Purge expired entry if present
    if let Err(e) = sqlx::query(
        "DELETE FROM idempotency_keys WHERE actor_user_id = $1 AND endpoint = $2 AND idempotency_key = $3 AND expires_at <= NOW()",
    )
    .bind(&actor_id)
    .bind(&endpoint)
    .bind(&raw_key)
    .execute(&mut *tx)
    .await
    {
        let _ = tx.rollback().await;
        return AppError::from(e).into_response();
    }

    let lease_until = Utc::now() + chrono::Duration::seconds(LEASE_SECS);
    let claimed: Option<String> = match sqlx::query_scalar(
        r#"
        INSERT INTO idempotency_keys (
            actor_user_id, endpoint, idempotency_key, request_hash,
            status, lease_until, expires_at
        ) VALUES ($1, $2, $3, $4, 'started', $5, NOW() + INTERVAL '24 hours')
        ON CONFLICT (actor_user_id, endpoint, idempotency_key) DO NOTHING
        RETURNING actor_user_id
        "#,
    )
    .bind(&actor_id)
    .bind(&endpoint)
    .bind(&raw_key)
    .bind(&req_hash)
    .bind(lease_until)
    .fetch_optional(&mut *tx)
    .await
    {
        Ok(v) => v,
        Err(e) => {
            let _ = tx.rollback().await;
            return AppError::from(e).into_response();
        }
    };

    if claimed.is_none() {
        let existing: Option<IdempotencyRow> = match sqlx::query_as(
            r#"
            SELECT request_hash, status, response_status, response_body, lease_until
            FROM idempotency_keys
            WHERE actor_user_id = $1 AND endpoint = $2 AND idempotency_key = $3
            FOR UPDATE
            "#,
        )
        .bind(&actor_id)
        .bind(&endpoint)
        .bind(&raw_key)
        .fetch_optional(&mut *tx)
        .await
        {
            Ok(v) => v,
            Err(e) => {
                let _ = tx.rollback().await;
                return AppError::from(e).into_response();
            }
        };

        let Some(row) = existing else {
            let _ = tx.rollback().await;
            return AppError::conflict(
                "Status idempotency sedang berubah, silakan coba sesaat lagi.",
            )
            .into_response();
        };

        {
            if row.request_hash != req_hash {
                let _ = tx.rollback().await;
                return AppError::unprocessable(
                    "IDEMPOTENCY_PAYLOAD_MISMATCH",
                    "Idempotency-Key telah digunakan untuk payload permintaan yang berbeda.",
                )
                .into_response();
            }

            match row.status.as_str() {
                "completed" => {
                    let _ = tx.commit().await;
                    let code = StatusCode::from_u16(row.response_status.unwrap_or(200) as u16)
                        .unwrap_or(StatusCode::OK);
                    let json_body = row.response_body.unwrap_or(Value::Null);
                    let mut resp = (code, axum::Json(json_body)).into_response();
                    resp.headers_mut().insert(
                        HeaderName::from_static("idempotent-replayed"),
                        HeaderValue::from_static("true"),
                    );
                    return resp;
                }
                "completed_unreplayable" => {
                    let _ = tx.rollback().await;
                    return AppError::Conflict {
                        code: "IDEMPOTENCY_RESPONSE_UNAVAILABLE",
                        message: "Operasi telah selesai dieksekusi tetapi respons melebihi batas replay. Periksa status terbaru.".to_string(),
                    }
                    .into_response();
                }
                "indeterminate" => {
                    let _ = tx.rollback().await;
                    return AppError::Conflict {
                        code: "IDEMPOTENCY_STATE_INDETERMINATE",
                        message: "Status permintaan sebelumnya belum terkonfirmasi pasca-gangguan. Periksa riwayat transaksi sebelum mencoba kunci baru.".to_string(),
                    }
                    .into_response();
                }
                "started" if row.lease_until > Utc::now() => {
                    let _ = tx.rollback().await;
                    return AppError::conflict(
                        "Permintaan dengan Idempotency-Key ini sedang diproses. Coba sesaat lagi.",
                    )
                    .into_response();
                }
                _ => {
                    // Stale lease (>45s): halt blind re-execution to guarantee zero double-debit
                    let _ = sqlx::query(
                        "UPDATE idempotency_keys SET status = 'indeterminate', updated_at = NOW() WHERE actor_user_id = $1 AND endpoint = $2 AND idempotency_key = $3",
                    )
                    .bind(&actor_id)
                    .bind(&endpoint)
                    .bind(&raw_key)
                    .execute(&mut *tx)
                    .await;
                    let _ = tx.commit().await;
                    return AppError::Conflict {
                        code: "IDEMPOTENCY_STATE_INDETERMINATE",
                        message: "Permintaan sebelumnya terhenti di tengah proses. Verifikasi status transaksi Anda terlebih dahulu.".to_string(),
                    }
                    .into_response();
                }
            }
        }
    }

    if let Err(e) = tx.commit().await {
        return AppError::from(e).into_response();
    }

    let resp = next.run(rebuilt_req).await;
    let status = resp.status();
    let (resp_parts, resp_body) = resp.into_parts();
    let resp_bytes = match to_bytes(resp_body, 2 * 1024 * 1024).await {
        Ok(b) => b,
        Err(_) => {
            if status.is_success() {
                mark_unreplayable(&state.db, &actor_id, &endpoint, &raw_key, status).await;
            }
            return AppError::internal("Failed reading response body").into_response();
        }
    };

    if status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error() {
        let _ = sqlx::query(
            "DELETE FROM idempotency_keys WHERE actor_user_id = $1 AND endpoint = $2 AND idempotency_key = $3 AND status = 'started'",
        )
        .bind(&actor_id)
        .bind(&endpoint)
        .bind(&raw_key)
        .execute(&state.db)
        .await;
    } else if resp_bytes.len() <= MAX_IDEMPOTENCY_RESPONSE_BODY {
        if let Ok(parsed_json) = serde_json::from_slice::<Value>(&resp_bytes) {
            let _ = sqlx::query(
                r#"
                UPDATE idempotency_keys
                SET status = 'completed',
                    response_status = $1,
                    response_body = $2,
                    updated_at = NOW()
                WHERE actor_user_id = $3 AND endpoint = $4 AND idempotency_key = $5
                  AND status = 'started'
                "#,
            )
            .bind(status.as_u16() as i32)
            .bind(parsed_json)
            .bind(&actor_id)
            .bind(&endpoint)
            .bind(&raw_key)
            .execute(&state.db)
            .await;
        } else if status.is_success() {
            mark_unreplayable(&state.db, &actor_id, &endpoint, &raw_key, status).await;
        }
    } else if status.is_success() {
        mark_unreplayable(&state.db, &actor_id, &endpoint, &raw_key, status).await;
    }

    Response::from_parts(resp_parts, Body::from(resp_bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_idempotency_key_and_hash_validation() {
        assert!(is_valid_idempotency_key(
            "550e8400-e29b-41d4-a716-446655440000"
        ));
        assert!(!is_valid_idempotency_key(""));
        assert!(!is_valid_idempotency_key("has space"));

        let h1 = compute_request_hash("POST", "/api/billing/tokens", br#"{"packId":"pack_5"}"#);
        let h2 = compute_request_hash("POST", "/api/billing/tokens", br#"{"packId":"pack_1"}"#);
        assert_ne!(h1, h2);
        assert_eq!(h1.len(), 64);
    }
}
