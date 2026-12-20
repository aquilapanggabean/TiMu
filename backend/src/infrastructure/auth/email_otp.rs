use chrono::{Duration, Utc};
use rand::RngCore;
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::{Postgres, Transaction};
use subtle::ConstantTimeEq;
use uuid::Uuid;

use crate::error::AppError;

pub const OTP_TTL_SECS: i64 = 600; // 10 minutes
pub const OTP_MAX_ATTEMPTS: i32 = 5;
pub const OTP_RESEND_COOLDOWN_SECS: i64 = 60;

#[derive(Clone)]
pub struct EmailOtpService {
    resend_api_key: Option<String>,
    brevo_api_key: Option<String>,
    email_from: String,
    require_email_otp: bool,
    is_production: bool,
    http: reqwest::Client,
}

impl EmailOtpService {
    pub fn new(
        resend_api_key: Option<String>,
        brevo_api_key: Option<String>,
        email_from: String,
        require_email_otp: bool,
        is_production: bool,
        http: reqwest::Client,
    ) -> Self {
        Self {
            resend_api_key: resend_api_key.filter(|s| !s.trim().is_empty()),
            brevo_api_key: brevo_api_key.filter(|s| !s.trim().is_empty()),
            email_from,
            require_email_otp,
            is_production,
            http,
        }
    }

    pub fn has_provider(&self) -> bool {
        self.resend_api_key.is_some() || self.brevo_api_key.is_some()
    }

    /// Enforces Email OTP verification whenever:
    /// - A free email provider key (Resend or Brevo) is configured, OR
    /// - `REQUIRE_EMAIL_OTP=true` is explicitly set.
    pub fn is_required(&self) -> bool {
        self.require_email_otp || self.has_provider()
    }

    pub fn allow_dev_preview(&self) -> bool {
        !self.is_production && !self.has_provider()
    }

    pub fn generate_otp_code() -> String {
        let mut buf = [0u8; 4];
        rand::rngs::OsRng.fill_bytes(&mut buf);
        let num = u32::from_be_bytes(buf) % 1_000_000;
        format!("{num:06}")
    }

    pub fn hash_otp(user_id: &str, code: &str) -> String {
        let mut hasher = Sha256::new();
        hasher.update(b"timu-otp-v1:");
        hasher.update(user_id.as_bytes());
        hasher.update(b":");
        hasher.update(code.trim().as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn hash_reset_otp(user_id: &str, code: &str) -> String {
        let mut hasher = Sha256::new();
        hasher.update(b"timu-reset-otp-v1:");
        hasher.update(user_id.as_bytes());
        hasher.update(b":");
        hasher.update(code.trim().as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn verify_otp_hash(user_id: &str, code: &str, expected_hex: &str) -> bool {
        let actual = Self::hash_otp(user_id, code);
        if actual.len() != expected_hex.len() {
            return false;
        }
        actual.as_bytes().ct_eq(expected_hex.as_bytes()).into()
    }

    pub fn verify_reset_otp_hash(user_id: &str, code: &str, expected_hex: &str) -> bool {
        let actual = Self::hash_reset_otp(user_id, code);
        if actual.len() != expected_hex.len() {
            return false;
        }
        actual.as_bytes().ct_eq(expected_hex.as_bytes()).into()
    }

    /// Creates a fresh 6-digit password-reset OTP in PostgreSQL (prefixed `rst_`, separate from email verification OTPs).
    pub async fn create_reset_otp_tx(
        tx: &mut Transaction<'_, Postgres>,
        user_id: &str,
    ) -> Result<(String, chrono::DateTime<Utc>), AppError> {
        let recent: Option<chrono::DateTime<Utc>> = sqlx::query_scalar(
            r#"
            SELECT created_at
            FROM email_verification_otps
            WHERE user_id = $1 AND id LIKE 'rst_%' AND consumed_at IS NULL
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .fetch_optional(&mut **tx)
        .await?;

        let now = Utc::now();
        if let Some(last_sent) = recent {
            let elapsed = (now - last_sent).num_seconds();
            if elapsed < OTP_RESEND_COOLDOWN_SECS {
                let wait = (OTP_RESEND_COOLDOWN_SECS - elapsed).max(1);
                return Err(AppError::too_many_requests(format!(
                    "Kode reset baru saja dikirim. Tunggu {wait} detik sebelum meminta ulang."
                )));
            }
        }

        sqlx::query(
            "UPDATE email_verification_otps SET consumed_at = NOW() WHERE user_id = $1 AND id LIKE 'rst_%' AND consumed_at IS NULL",
        )
        .bind(user_id)
        .execute(&mut **tx)
        .await?;

        let code = Self::generate_otp_code();
        let otp_hash = Self::hash_reset_otp(user_id, &code);
        let otp_id = format!("rst_{}", Uuid::new_v4().simple());
        let expires_at = now + Duration::seconds(OTP_TTL_SECS);

        sqlx::query(
            r#"
            INSERT INTO email_verification_otps (id, user_id, otp_hash, attempts, max_attempts, expires_at, created_at)
            VALUES ($1, $2, $3, 0, $4, $5, $6)
            "#,
        )
        .bind(&otp_id)
        .bind(user_id)
        .bind(&otp_hash)
        .bind(OTP_MAX_ATTEMPTS)
        .bind(expires_at)
        .bind(now)
        .execute(&mut **tx)
        .await?;

        Ok((code, expires_at))
    }

    /// Creates a fresh 6-digit OTP in PostgreSQL (invalidating previous unconsumed OTPs for this user).
    pub async fn create_otp_tx(
        tx: &mut Transaction<'_, Postgres>,
        user_id: &str,
    ) -> Result<(String, chrono::DateTime<Utc>), AppError> {
        // Enforce 60-second resend cooldown
        let recent: Option<chrono::DateTime<Utc>> = sqlx::query_scalar(
            r#"
            SELECT created_at
            FROM email_verification_otps
            WHERE user_id = $1 AND id LIKE 'otp_%' AND consumed_at IS NULL
            ORDER BY created_at DESC
            LIMIT 1
            "#,
        )
        .bind(user_id)
        .fetch_optional(&mut **tx)
        .await?;

        let now = Utc::now();
        if let Some(last_sent) = recent {
            let elapsed = (now - last_sent).num_seconds();
            if elapsed < OTP_RESEND_COOLDOWN_SECS {
                let wait = (OTP_RESEND_COOLDOWN_SECS - elapsed).max(1);
                return Err(AppError::too_many_requests(format!(
                    "Kode OTP baru saja dikirim. Tunggu {wait} detik sebelum meminta ulang."
                )));
            }
        }

        // Invalidate older active OTPs
        sqlx::query(
            "UPDATE email_verification_otps SET consumed_at = NOW() WHERE user_id = $1 AND id LIKE 'otp_%' AND consumed_at IS NULL",
        )
        .bind(user_id)
        .execute(&mut **tx)
        .await?;

        let code = Self::generate_otp_code();
        let otp_hash = Self::hash_otp(user_id, &code);
        let otp_id = format!("otp_{}", Uuid::new_v4().simple());
        let expires_at = now + Duration::seconds(OTP_TTL_SECS);

        sqlx::query(
            r#"
            INSERT INTO email_verification_otps (id, user_id, otp_hash, attempts, max_attempts, expires_at, created_at)
            VALUES ($1, $2, $3, 0, $4, $5, $6)
            "#,
        )
        .bind(&otp_id)
        .bind(user_id)
        .bind(&otp_hash)
        .bind(OTP_MAX_ATTEMPTS)
        .bind(expires_at)
        .bind(now)
        .execute(&mut **tx)
        .await?;

        Ok((code, expires_at))
    }

    /// Sends the 6-digit OTP email via Resend (Free 3,000/mo) or Brevo (Free 300/day).
    /// Returns `Ok(Some(code))` ONLY in non-production when no provider key is set (dev preview).
    pub async fn send_otp_email(
        &self,
        to_email: &str,
        recipient_name: &str,
        code: &str,
    ) -> Result<Option<String>, AppError> {
        let subject = format!("[TiMu] Kode Verifikasi Email Anda: {code}");
        let html = format!(
            r#"<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FAF9F6;border:1px solid #E6E2DA;border-radius:16px;color:#0F172A">
  <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#3730A3;margin:0 0 8px">TiMu · TITIK TEMU</p>
  <h2 style="margin:0 0 12px;font-size:20px">Verifikasi Alamat Email Anda</h2>
  <p style="font-size:14px;line-height:1.6;color:#475569;margin:0 0 20px">Halo {recipient_name}, masukkan kode OTP 6 digit berikut untuk mengaktifkan akun TiMu Anda dan mengklaim bonus Token awal (khusus UMKM):</p>
  <div style="background:#0F172A;color:#FFFFFF;font-family:monospace;font-size:32px;font-weight:800;letter-spacing:10px;text-align:center;padding:18px;border-radius:12px;margin:0 0 20px">{code}</div>
  <p style="font-size:12px;color:#64748B;margin:0">Kode ini berlaku selama <strong>10 menit</strong> dan bersifat rahasia. Jangan bagikan kode ini kepada siapa pun.</p>
</div>"#
        );
        self.send_transactional_email(to_email, recipient_name, &subject, &html, code)
            .await
    }

    pub async fn send_reset_otp_email(
        &self,
        to_email: &str,
        recipient_name: &str,
        code: &str,
    ) -> Result<Option<String>, AppError> {
        let subject = format!("[TiMu] Kode Reset Kata Sandi Anda: {code}");
        let html = format!(
            r#"<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FAF9F6;border:1px solid #E6E2DA;border-radius:16px;color:#0F172A">
  <p style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#3730A3;margin:0 0 8px">TiMu · TITIK TEMU</p>
  <h2 style="margin:0 0 12px;font-size:20px">Reset Kata Sandi Akun</h2>
  <p style="font-size:14px;line-height:1.6;color:#475569;margin:0 0 20px">Halo {recipient_name}, kami menerima permintaan reset kata sandi untuk akun TiMu Anda. Masukkan kode OTP 6 digit berikut untuk membuat kata sandi baru:</p>
  <div style="background:#0F172A;color:#FFFFFF;font-family:monospace;font-size:32px;font-weight:800;letter-spacing:10px;text-align:center;padding:18px;border-radius:12px;margin:0 0 20px">{code}</div>
  <p style="font-size:12px;color:#64748B;margin:0">Kode berlaku <strong>10 menit</strong>. Jika Anda tidak merasa meminta reset ini, abaikan email ini — akun Anda tetap aman.</p>
</div>"#
        );
        self.send_transactional_email(to_email, recipient_name, &subject, &html, code)
            .await
    }

    async fn send_transactional_email(
        &self,
        to_email: &str,
        recipient_name: &str,
        subject: &str,
        html: &str,
        code: &str,
    ) -> Result<Option<String>, AppError> {

        if let Some(ref api_key) = self.resend_api_key {
            let resp = self
                .http
                .post("https://api.resend.com/emails")
                .bearer_auth(api_key)
                .json(&json!({
                    "from": self.email_from,
                    "to": [to_email],
                    "subject": subject,
                    "html": html,
                }))
                .send()
                .await
                .map_err(|e| {
                    tracing::error!(error = %e, "Resend OTP email network error");
                    AppError::service_unavailable(
                        "Gagal mengirim email OTP melalui Resend. Coba lagi sebentar.",
                    )
                })?;
            if !resp.status().is_success() {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                tracing::error!(status = %status, body = %body, "Resend API rejected OTP email");
                return Err(AppError::service_unavailable(
                    "Layanan pengiriman email OTP menolak permintaan. Periksa konfigurasi RESEND_API_KEY / EMAIL_FROM.",
                ));
            }
            return Ok(None);
        }

        if let Some(ref api_key) = self.brevo_api_key {
            let sender_email = self
                .email_from
                .split('<')
                .nth(1)
                .and_then(|s| s.split('>').next())
                .unwrap_or(self.email_from.as_str())
                .trim();
            let resp = self
                .http
                .post("https://api.brevo.com/v3/smtp/email")
                .header("api-key", api_key)
                .json(&json!({
                    "sender": { "name": "TiMu Security", "email": sender_email },
                    "to": [{ "email": to_email, "name": recipient_name }],
                    "subject": subject,
                    "htmlContent": html,
                }))
                .send()
                .await
                .map_err(|e| {
                    tracing::error!(error = %e, "Brevo OTP email network error");
                    AppError::service_unavailable(
                        "Gagal mengirim email OTP melalui Brevo. Coba lagi sebentar.",
                    )
                })?;
            if !resp.status().is_success() {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                tracing::error!(status = %status, body = %body, "Brevo API rejected OTP email");
                return Err(AppError::service_unavailable(
                    "Layanan pengiriman email OTP Brevo menolak permintaan. Periksa BREVO_API_KEY.",
                ));
            }
            return Ok(None);
        }

        if self.allow_dev_preview() {
            tracing::info!(to = %to_email, otp = %code, "DEV Email OTP preview (no RESEND_API_KEY/BREVO_API_KEY configured)");
            return Ok(Some(code.to_string()));
        }

        Err(AppError::service_unavailable(
            "Pengiriman email OTP aktif namun RESEND_API_KEY atau BREVO_API_KEY belum dikonfigurasi.",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_otp_generation_and_hash_verification() {
        let code = EmailOtpService::generate_otp_code();
        assert_eq!(code.len(), 6);
        assert!(code.chars().all(|c| c.is_ascii_digit()));

        let hash = EmailOtpService::hash_otp("usr_123", &code);
        assert!(EmailOtpService::verify_otp_hash("usr_123", &code, &hash));
        assert!(!EmailOtpService::verify_otp_hash("usr_999", &code, &hash));
        assert!(!EmailOtpService::verify_otp_hash(
            "usr_123", "000000", &hash
        ));
    }
}
