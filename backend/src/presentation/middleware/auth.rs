use axum::{async_trait, extract::FromRequestParts, http::request::Parts};

use crate::domain::validators::sanitize_session_key;
use crate::error::AppError;
use crate::infrastructure::db::seed::ensure_demo_workspace;
use crate::presentation::state::AppState;

#[derive(Debug, Clone)]
pub struct AuthContext {
    pub user_id: String,
    pub is_demo_session: bool,
    pub token_version: Option<i32>,
}

#[async_trait]
impl FromRequestParts<AppState> for AuthContext {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        // 1. Check Authorization: Bearer <JWT>
        if let Some(auth_header) = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
        {
            if let Some(token) = auth_header.strip_prefix("Bearer ").map(str::trim) {
                let claims = state.decode_jwt_claims(token).ok_or_else(|| {
                    AppError::unauthorized("Token autentikasi tidak valid atau kedaluwarsa.")
                })?;
                state
                    .verify_active_token_version(&claims.sub, Some(claims.ver))
                    .await?;
                return Ok(AuthContext {
                    user_id: claims.sub,
                    is_demo_session: false,
                    token_version: Some(claims.ver),
                });
            }
        }

        // 2. Fallback to x-timu-session when ALLOW_DEMO_SESSION=true
        if state.config.allow_demo_session {
            let raw_session = parts
                .headers
                .get("x-timu-session")
                .and_then(|v| v.to_str().ok())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("demo_default");

            let safe_key = sanitize_session_key(raw_session);
            let user_id = if safe_key == "demo_default" {
                "demo_user_1".to_string()
            } else if safe_key.starts_with("demo_") {
                safe_key
            } else {
                format!("demo_sess_{safe_key}")
            };

            ensure_demo_workspace(
                &state.db,
                &state.pii_cipher,
                &user_id,
                state.config.starter_employer_tokens,
            )
            .await?;

            return Ok(AuthContext {
                user_id,
                is_demo_session: true,
                token_version: None,
            });
        }

        Err(AppError::unauthorized(
            "Autentikasi diperlukan. Kirim header Authorization: Bearer <token>.",
        ))
    }
}

#[derive(Debug, Clone)]
pub struct AdminContext {
    pub user_id: String,
    pub platform_role: String,
}

pub fn is_privileged_platform_role(role: &str) -> bool {
    matches!(role, "admin" | "mediator")
}

impl AdminContext {
    pub fn require_full_admin(&self) -> Result<(), AppError> {
        if self.platform_role == "admin" {
            Ok(())
        } else {
            Err(AppError::forbidden("Aksi ini khusus Administrator TiMu."))
        }
    }
}

#[async_trait]
impl FromRequestParts<AppState> for AdminContext {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth = AuthContext::from_request_parts(parts, state).await?;
        if auth.is_demo_session {
            return Err(AppError::forbidden(
                "Akses konsol admin ditolak untuk sesi demo.",
            ));
        }

        let row: Option<(String, Option<chrono::DateTime<chrono::Utc>>)> =
            sqlx::query_as("SELECT platform_role, erased_at FROM users WHERE id = $1")
                .bind(&auth.user_id)
                .fetch_optional(&state.db)
                .await?;

        let Some((platform_role, erased_at)) = row else {
            return Err(AppError::unauthorized("Akun admin tidak ditemukan."));
        };

        if erased_at.is_some() {
            return Err(AppError::unauthorized("Akun telah dihapus."));
        }

        if !is_privileged_platform_role(&platform_role) {
            return Err(AppError::forbidden(
                "Akses ditolak: hanya Administrator atau Mediator TiMu yang diizinkan.",
            ));
        }

        Ok(AdminContext {
            user_id: auth.user_id,
            platform_role,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_admin_context_require_full_admin() {
        let admin = AdminContext {
            user_id: "usr_admin".to_string(),
            platform_role: "admin".to_string(),
        };
        let mediator = AdminContext {
            user_id: "usr_med".to_string(),
            platform_role: "mediator".to_string(),
        };
        assert!(admin.require_full_admin().is_ok());
        assert!(mediator.require_full_admin().is_err());
    }
}
