use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use std::sync::{atomic::AtomicBool, Arc};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::error::AppError;
use crate::infrastructure::{
    auth::{
        email_otp::EmailOtpService, human_check::HumanVerificationService,
        jwks_cache::GoogleJwksCache,
    },
    crypto::{password_hasher::PasswordService, pii_cipher::PiiCipher},
    payment::PaymentRegistry,
    storage::s3_storage::S3Storage,
    ws::{broker::WsEventBroker, hub::LocalWsHub},
};
use crate::presentation::{
    dto::{ChatMessage, EscrowContract, VerifiableCertificate},
    middleware::metrics::RedMetrics,
};

pub const JWT_ISSUER: &str = "timu-api";
pub const JWT_AUDIENCE: &str = "timu-client";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JwtClaims {
    pub sub: String,
    pub jti: String,
    pub sid: String,
    pub iss: String,
    pub aud: String,
    pub ver: i32,
    pub email_verified: bool,
    pub iat: usize,
    pub exp: usize,
}

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub db: PgPool,
    pub http_client: reqwest::Client,
    pub pii_cipher: PiiCipher,
    pub password_service: PasswordService,
    pub human_check: HumanVerificationService,
    pub email_otp: EmailOtpService,
    pub google_jwks: GoogleJwksCache,
    pub s3: S3Storage,
    pub payments: PaymentRegistry,
    pub ws_hub: LocalWsHub,
    pub ws_broker: Arc<dyn WsEventBroker>,
    pub metrics: RedMetrics,
    pub shutting_down: Arc<AtomicBool>,
}

impl AppState {
    pub fn issue_jwt(
        &self,
        user_id: &str,
        email_verified: bool,
        token_version: i32,
        session_id: Uuid,
    ) -> Result<String, AppError> {
        let now = chrono::Utc::now();
        let exp =
            (now + chrono::Duration::seconds(self.config.jwt_access_ttl_secs)).timestamp() as usize;
        let claims = JwtClaims {
            sub: user_id.to_string(),
            jti: Uuid::new_v4().to_string(),
            sid: session_id.to_string(),
            iss: JWT_ISSUER.to_string(),
            aud: JWT_AUDIENCE.to_string(),
            ver: token_version,
            email_verified,
            iat: now.timestamp() as usize,
            exp,
        };
        encode(
            &Header::new(Algorithm::HS256),
            &claims,
            &EncodingKey::from_secret(self.config.jwt_secret.as_bytes()),
        )
        .map_err(|e| AppError::internal(format!("JWT encode failed: {e}")))
    }

    pub fn decode_jwt_claims(&self, token: &str) -> Option<JwtClaims> {
        let mut validation = Validation::new(Algorithm::HS256);
        validation.set_issuer(&[JWT_ISSUER]);
        validation.set_audience(&[JWT_AUDIENCE]);
        validation.validate_exp = true;

        let data = decode::<JwtClaims>(
            token,
            &DecodingKey::from_secret(self.config.jwt_secret.as_bytes()),
            &validation,
        )
        .ok()?;
        Some(data.claims)
    }

    pub fn decode_jwt_user_id(&self, token: &str) -> Option<String> {
        self.decode_jwt_claims(token).map(|c| c.sub)
    }

    /// Verifies `token_version` against DB on critical financial mutations (instant revocation).
    pub async fn verify_active_token_version(
        &self,
        user_id: &str,
        claimed_ver: Option<i32>,
    ) -> Result<(), AppError> {
        let Some(ver) = claimed_ver else {
            return Ok(());
        };
        let row: Option<(i32, Option<chrono::DateTime<chrono::Utc>>)> =
            sqlx::query_as("SELECT token_version, erased_at FROM users WHERE id = $1")
                .bind(user_id)
                .fetch_optional(&self.db)
                .await?;
        match row {
            Some((db_ver, None)) if db_ver == ver => Ok(()),
            _ => Err(AppError::unauthorized(
                "Sesi telah dicabut atau kedaluwarsa. Silakan masuk kembali.",
            )),
        }
    }

    pub async fn is_conversation_participant(
        &self,
        conversation_id: &str,
        user_id: &str,
    ) -> Result<bool, sqlx::Error> {
        let exists: Option<String> = sqlx::query_scalar(
            "SELECT id FROM conversations WHERE id = $1 AND (employer_id = $2 OR talent_id = $2)",
        )
        .bind(conversation_id)
        .bind(user_id)
        .fetch_optional(&self.db)
        .await?;
        Ok(exists.is_some())
    }

    pub async fn broadcast_message_created(
        &self,
        room_id: &str,
        message: ChatMessage,
        contract: Option<EscrowContract>,
        certificate: Option<VerifiableCertificate>,
    ) {
        let payload = json!({
            "type": "message:created",
            "message": message,
            "contract": contract,
            "certificate": certificate,
        });
        self.ws_broker
            .broadcast_room(room_id, payload.to_string())
            .await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_jwt_strict_issuer_audience_claims() {
        let now = chrono::Utc::now();
        let claims = JwtClaims {
            sub: "usr_1".to_string(),
            jti: Uuid::new_v4().to_string(),
            sid: Uuid::new_v4().to_string(),
            iss: JWT_ISSUER.to_string(),
            aud: JWT_AUDIENCE.to_string(),
            ver: 1,
            email_verified: true,
            iat: now.timestamp() as usize,
            exp: (now + chrono::Duration::minutes(15)).timestamp() as usize,
        };
        let secret = b"super-secret-jwt-key-for-testing";
        let token = encode(
            &Header::new(Algorithm::HS256),
            &claims,
            &EncodingKey::from_secret(secret),
        )
        .unwrap();

        let mut val = Validation::new(Algorithm::HS256);
        val.set_issuer(&[JWT_ISSUER]);
        val.set_audience(&[JWT_AUDIENCE]);
        let decoded = decode::<JwtClaims>(&token, &DecodingKey::from_secret(secret), &val)
            .unwrap()
            .claims;
        assert_eq!(decoded.sub, "usr_1");
        assert_eq!(decoded.ver, 1);

        let mut wrong_aud = Validation::new(Algorithm::HS256);
        wrong_aud.set_issuer(&[JWT_ISSUER]);
        wrong_aud.set_audience(&["other-aud"]);
        assert!(
            decode::<JwtClaims>(&token, &DecodingKey::from_secret(secret), &wrong_aud).is_err()
        );
    }
}
