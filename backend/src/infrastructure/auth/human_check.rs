use chrono::Utc;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, OnceLock};
use subtle::ConstantTimeEq;
use tokio::sync::Mutex;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::error::AppError;

const CHALLENGE_TTL_SECS: i64 = 600; // 10 minutes
const MIN_HUMAN_SOLVE_MS: i64 = 1200; // 1.2s minimum interaction time on signup
const DEFAULT_POW_DIFFICULTY: u8 = 14; // ~16k SHA-256 hashes (~15-40ms in browser, costly for bulk bots)

const LOGIN_LOCKOUT_THRESHOLD: u32 = 5;
const LOGIN_LOCKOUT_SECS: i64 = 300; // 5 minutes cooldown after 5 consecutive failures

/// Community-maintained blocklist (disposable-email-domains/disposable-email-domains),
/// one lowercase domain per line. Refresh by re-downloading `disposable_email_blocklist.conf`.
const DISPOSABLE_EMAIL_LIST: &str = include_str!("disposable_email_domains.txt");

/// Domains we blocked before adopting the public list that it does not contain.
const EXTRA_DISPOSABLE_EMAIL_DOMAINS: &[&str] = &["tempmail.com", "burnermail.io"];

fn disposable_email_domains() -> &'static HashSet<&'static str> {
    static DOMAINS: OnceLock<HashSet<&'static str>> = OnceLock::new();
    DOMAINS.get_or_init(|| {
        DISPOSABLE_EMAIL_LIST
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .chain(EXTRA_DISPOSABLE_EMAIL_DOMAINS.iter().copied())
            .collect()
    })
}

#[derive(Debug, Clone, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AuthChallengeResponse {
    pub mode: String,
    pub challenge_id: String,
    pub nonce: String,
    pub difficulty: u8,
    pub issued_at_ms: i64,
    pub expires_at_ms: i64,
    pub signature: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub turnstile_site_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub google_client_id: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct HumanVerificationInput<'a> {
    pub captcha_token: Option<&'a str>,
    pub challenge_id: Option<&'a str>,
    pub challenge_nonce: Option<&'a str>,
    pub challenge_issued_at_ms: Option<i64>,
    pub challenge_expires_at_ms: Option<i64>,
    pub challenge_signature: Option<&'a str>,
    pub pow_nonce: Option<&'a str>,
    pub website_honeypot: Option<&'a str>,
    pub remote_ip: Option<&'a str>,
}

#[derive(Debug, Deserialize)]
struct TurnstileVerifyResponse {
    success: bool,
    #[serde(default, rename = "error-codes")]
    error_codes: Vec<String>,
}

#[derive(Debug, Clone)]
struct LoginFailureEntry {
    count: u32,
    locked_until_ms: Option<i64>,
    last_attempt_ms: i64,
}

#[derive(Clone)]
pub struct HumanVerificationService {
    hmac_secret: Vec<u8>,
    turnstile_secret_key: Option<String>,
    turnstile_site_key: Option<String>,
    http: reqwest::Client,
    consumed_challenges: Arc<Mutex<HashMap<String, i64>>>,
    login_failures: Arc<Mutex<HashMap<String, LoginFailureEntry>>>,
}

impl HumanVerificationService {
    pub fn new(
        jwt_secret: &str,
        turnstile_secret_key: Option<String>,
        turnstile_site_key: Option<String>,
        http: reqwest::Client,
    ) -> Self {
        let mut hasher = Sha256::new();
        hasher.update(b"timu-human-challenge-v1:");
        hasher.update(jwt_secret.as_bytes());
        let derived = hasher.finalize().to_vec();

        Self {
            hmac_secret: derived,
            turnstile_secret_key: turnstile_secret_key.filter(|s| !s.trim().is_empty()),
            turnstile_site_key: turnstile_site_key.filter(|s| !s.trim().is_empty()),
            http,
            consumed_challenges: Arc::new(Mutex::new(HashMap::new())),
            login_failures: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn is_turnstile_enabled(&self) -> bool {
        self.turnstile_secret_key.is_some() && self.turnstile_site_key.is_some()
    }

    pub fn issue_challenge(&self) -> AuthChallengeResponse {
        let now_ms = Utc::now().timestamp_millis();
        let expires_at_ms = now_ms + CHALLENGE_TTL_SECS * 1000;
        let challenge_id = format!("chg_{}", Uuid::new_v4().simple());
        let mut nonce_bytes = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let nonce = hex::encode(nonce_bytes);
        let difficulty = DEFAULT_POW_DIFFICULTY;
        let signature =
            self.sign_challenge(&challenge_id, &nonce, difficulty, now_ms, expires_at_ms);

        let mode = if self.is_turnstile_enabled() {
            "turnstile"
        } else {
            "pow_interactive"
        };

        AuthChallengeResponse {
            mode: mode.to_string(),
            challenge_id,
            nonce,
            difficulty,
            issued_at_ms: now_ms,
            expires_at_ms,
            signature,
            turnstile_site_key: self.turnstile_site_key.clone(),
            google_client_id: None,
        }
    }

    fn sign_challenge(
        &self,
        challenge_id: &str,
        nonce: &str,
        difficulty: u8,
        issued_at_ms: i64,
        expires_at_ms: i64,
    ) -> String {
        let mut hasher = Sha256::new();
        hasher.update(&self.hmac_secret);
        hasher.update(b"|");
        hasher.update(challenge_id.as_bytes());
        hasher.update(b"|");
        hasher.update(nonce.as_bytes());
        hasher.update(b"|");
        hasher.update(difficulty.to_string().as_bytes());
        hasher.update(b"|");
        hasher.update(issued_at_ms.to_string().as_bytes());
        hasher.update(b"|");
        hasher.update(expires_at_ms.to_string().as_bytes());
        hex::encode(hasher.finalize())
    }

    fn verify_signature(
        &self,
        challenge_id: &str,
        nonce: &str,
        difficulty: u8,
        issued_at_ms: i64,
        expires_at_ms: i64,
        provided_sig: &str,
    ) -> bool {
        let expected =
            self.sign_challenge(challenge_id, nonce, difficulty, issued_at_ms, expires_at_ms);
        let provided = provided_sig.trim().to_ascii_lowercase();
        if expected.len() != provided.len() {
            return false;
        }
        expected.as_bytes().ct_eq(provided.as_bytes()).into()
    }

    pub fn has_leading_zero_bits(bytes: &[u8], difficulty: u8) -> bool {
        let full_bytes = (difficulty / 8) as usize;
        let rem_bits = difficulty % 8;
        if bytes.len() < full_bytes + usize::from(rem_bits > 0) {
            return false;
        }
        for b in &bytes[..full_bytes] {
            if *b != 0 {
                return false;
            }
        }
        if rem_bits > 0 {
            let mask = 0xFFu8 << (8 - rem_bits);
            if (bytes[full_bytes] & mask) != 0 {
                return false;
            }
        }
        true
    }

    pub fn verify_pow_solution(
        challenge_id: &str,
        nonce: &str,
        pow_nonce: &str,
        difficulty: u8,
    ) -> bool {
        let mut hasher = Sha256::new();
        hasher.update(challenge_id.as_bytes());
        hasher.update(b":");
        hasher.update(nonce.as_bytes());
        hasher.update(b":");
        hasher.update(pow_nonce.trim().as_bytes());
        let digest = hasher.finalize();
        Self::has_leading_zero_bits(&digest, difficulty)
    }

    pub async fn verify_human(
        &self,
        input: HumanVerificationInput<'_>,
        enforce_min_delay: bool,
    ) -> Result<(), AppError> {
        // 1. Honeypot trap: automated DOM-fillers blindly populate hidden fields
        if let Some(hp) = input.website_honeypot {
            if !hp.trim().is_empty() {
                tracing::warn!("Auth honeypot triggered; rejecting automated request");
                return Err(AppError::forbidden(
                    "Permintaan ditolak oleh sistem keamanan anti-bot.",
                ));
            }
        }

        // 2. Cloudflare Turnstile verification if configured (100% free tier)
        if let Some(ref secret) = self.turnstile_secret_key {
            let token = input
                .captcha_token
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .ok_or_else(|| {
                    AppError::bad_request(
                        "Harap selesaikan verifikasi 'Saya bukan robot' terlebih dahulu.",
                    )
                })?;

            let mut form = vec![("secret", secret.as_str()), ("response", token)];
            if let Some(ip) = input.remote_ip.filter(|s| !s.is_empty() && *s != "unknown") {
                form.push(("remoteip", ip));
            }

            let resp = self
                .http
                .post("https://challenges.cloudflare.com/turnstile/v0/siteverify")
                .form(&form)
                .send()
                .await
                .map_err(|e| {
                    tracing::warn!(error = %e, "Turnstile verification network error");
                    AppError::service_unavailable(
                        "Layanan verifikasi anti-bot sementara tidak terjangkau. Coba lagi.",
                    )
                })?;

            let parsed: TurnstileVerifyResponse = resp.json().await.map_err(|_| {
                AppError::service_unavailable("Respons verifikasi anti-bot tidak valid.")
            })?;

            if !parsed.success {
                tracing::warn!(codes = ?parsed.error_codes, "Turnstile verification failed");
                return Err(AppError::forbidden(
                    "Verifikasi 'Saya bukan robot' tidak valid atau kedaluwarsa. Muat ulang verifikasi.",
                ));
            }
            return Ok(());
        }

        // 3. Built-in server-signed Proof-of-Work + timing + single-use anti-replay verification
        let challenge_id = input
            .challenge_id
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::bad_request(
                    "Harap centang verifikasi 'Saya bukan robot' terlebih dahulu.",
                )
            })?;
        let nonce = input
            .challenge_nonce
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| AppError::bad_request("Token tantangan keamanan tidak lengkap."))?;
        let issued_at_ms = input
            .challenge_issued_at_ms
            .ok_or_else(|| AppError::bad_request("Timestamp tantangan keamanan tidak valid."))?;
        let expires_at_ms = input
            .challenge_expires_at_ms
            .ok_or_else(|| AppError::bad_request("Masa berlaku tantangan keamanan tidak valid."))?;
        let sig = input
            .challenge_signature
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| AppError::bad_request("Tanda tangan tantangan keamanan tidak valid."))?;
        let pow_nonce = input
            .pow_nonce
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::bad_request(
                    "Verifikasi 'Saya bukan robot' belum selesai. Silakan centang ulang.",
                )
            })?;

        if !self.verify_signature(
            challenge_id,
            nonce,
            DEFAULT_POW_DIFFICULTY,
            issued_at_ms,
            expires_at_ms,
            sig,
        ) {
            return Err(AppError::forbidden(
                "Tanda tangan verifikasi keamanan tidak valid.",
            ));
        }

        let now_ms = Utc::now().timestamp_millis();
        if now_ms > expires_at_ms {
            return Err(AppError::bad_request(
                "Verifikasi keamanan kedaluwarsa. Silakan centang 'Saya bukan robot' lagi.",
            ));
        }
        if enforce_min_delay && now_ms.saturating_sub(issued_at_ms) < MIN_HUMAN_SOLVE_MS {
            return Err(AppError::too_many_requests(
                "Pendaftaran terlalu cepat terdeteksi seperti bot. Tunggu 2 detik lalu coba lagi.",
            ));
        }

        if !Self::verify_pow_solution(challenge_id, nonce, pow_nonce, DEFAULT_POW_DIFFICULTY) {
            return Err(AppError::forbidden(
                "Bukti verifikasi keamanan tidak sesuai. Silakan ulangi verifikasi.",
            ));
        }

        // Single-use anti-replay lock
        let mut consumed = self.consumed_challenges.lock().await;
        if consumed.len() > 2000 {
            consumed.retain(|_, exp| *exp > now_ms);
        }
        if consumed.contains_key(challenge_id) {
            return Err(AppError::forbidden(
                "Token verifikasi sudah pernah digunakan. Silakan centang ulang 'Saya bukan robot'.",
            ));
        }
        consumed.insert(challenge_id.to_string(), expires_at_ms);

        Ok(())
    }

    pub async fn check_login_lockout(&self, email_hash: &str) -> Result<(), AppError> {
        let now_ms = Utc::now().timestamp_millis();
        let guard = self.login_failures.lock().await;
        if let Some(entry) = guard.get(email_hash) {
            if let Some(until) = entry.locked_until_ms {
                if now_ms < until {
                    let secs_left = ((until - now_ms) / 1000).max(1);
                    return Err(AppError::too_many_requests(format!(
                        "Terlalu banyak percobaan login gagal. Coba lagi dalam {secs_left} detik."
                    )));
                }
            }
        }
        Ok(())
    }

    pub async fn record_login_failure(&self, email_hash: &str) {
        let now_ms = Utc::now().timestamp_millis();
        let mut guard = self.login_failures.lock().await;
        if guard.len() > 5000 {
            guard.retain(|_, v| now_ms.saturating_sub(v.last_attempt_ms) < 3_600_000);
        }
        let entry = guard
            .entry(email_hash.to_string())
            .or_insert(LoginFailureEntry {
                count: 0,
                locked_until_ms: None,
                last_attempt_ms: now_ms,
            });
        // Reset window if previous lockout expired or older than 15 minutes
        if entry.locked_until_ms.map(|u| now_ms >= u).unwrap_or(false)
            || now_ms.saturating_sub(entry.last_attempt_ms) > 900_000
        {
            entry.count = 0;
            entry.locked_until_ms = None;
        }
        entry.count += 1;
        entry.last_attempt_ms = now_ms;
        if entry.count >= LOGIN_LOCKOUT_THRESHOLD {
            entry.locked_until_ms = Some(now_ms + LOGIN_LOCKOUT_SECS * 1000);
        }
    }

    pub async fn clear_login_failures(&self, email_hash: &str) {
        let mut guard = self.login_failures.lock().await;
        guard.remove(email_hash);
    }
}

/// True when the email's domain, or any parent domain of it, is on the blocklist.
pub fn is_disposable_email(email: &str) -> bool {
    let Some((_, domain)) = email.rsplit_once('@') else {
        return false;
    };
    let normalized = domain.trim().trim_end_matches('.').to_ascii_lowercase();
    let set = disposable_email_domains();
    let mut candidate = normalized.as_str();
    loop {
        if set.contains(candidate) {
            return true;
        }
        match candidate.split_once('.') {
            Some((_, rest)) if rest.contains('.') => candidate = rest,
            _ => return false,
        }
    }
}

pub fn validate_registration_password(password: &str) -> Result<(), AppError> {
    if password.chars().count() < 8 {
        return Err(AppError::bad_request(
            "Kata sandi minimal 8 karakter dan wajib menggabungkan huruf serta angka.",
        ));
    }
    let has_letter = password.chars().any(|c| c.is_alphabetic());
    let has_digit = password.chars().any(|c| c.is_ascii_digit());
    if !has_letter || !has_digit {
        return Err(AppError::bad_request(
            "Kata sandi harus mengandung kombinasi huruf dan angka.",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solve_pow_for_test(challenge_id: &str, nonce: &str, difficulty: u8) -> String {
        for i in 0u64..1_000_000 {
            let candidate = i.to_string();
            if HumanVerificationService::verify_pow_solution(
                challenge_id,
                nonce,
                &candidate,
                difficulty,
            ) {
                return candidate;
            }
        }
        panic!("Failed to find PoW nonce in test");
    }

    #[tokio::test]
    async fn test_pow_challenge_verify_and_single_use_replay_block() {
        let svc = HumanVerificationService::new(
            "test-secret-key-1234567890",
            None,
            None,
            reqwest::Client::new(),
        );
        let chg = svc.issue_challenge();
        let pow = solve_pow_for_test(&chg.challenge_id, &chg.nonce, chg.difficulty);

        let res = svc
            .verify_human(
                HumanVerificationInput {
                    challenge_id: Some(&chg.challenge_id),
                    challenge_nonce: Some(&chg.nonce),
                    challenge_issued_at_ms: Some(chg.issued_at_ms),
                    challenge_expires_at_ms: Some(chg.expires_at_ms),
                    challenge_signature: Some(&chg.signature),
                    pow_nonce: Some(&pow),
                    ..Default::default()
                },
                false,
            )
            .await;
        assert!(res.is_ok());

        // Replay must be rejected
        let replay = svc
            .verify_human(
                HumanVerificationInput {
                    challenge_id: Some(&chg.challenge_id),
                    challenge_nonce: Some(&chg.nonce),
                    challenge_issued_at_ms: Some(chg.issued_at_ms),
                    challenge_expires_at_ms: Some(chg.expires_at_ms),
                    challenge_signature: Some(&chg.signature),
                    pow_nonce: Some(&pow),
                    ..Default::default()
                },
                false,
            )
            .await;
        assert!(replay.is_err());
    }

    #[tokio::test]
    async fn test_honeypot_rejects_bot() {
        let svc = HumanVerificationService::new(
            "test-secret-key-1234567890",
            None,
            None,
            reqwest::Client::new(),
        );
        let res = svc
            .verify_human(
                HumanVerificationInput {
                    website_honeypot: Some("https://spam-bot.example"),
                    ..Default::default()
                },
                false,
            )
            .await;
        assert!(res.is_err());
    }

    #[test]
    fn test_disposable_email_and_password_policy() {
        assert!(is_disposable_email("bot123@mailinator.com"));
        assert!(is_disposable_email("test@sub.yopmail.com"));
        assert!(!is_disposable_email("umkm@gmail.com"));
        assert!(is_disposable_email("a@MAILINATOR.com"));
        assert!(is_disposable_email("a@10minutemail.net"));
        assert!(is_disposable_email("a@x.y.guerrillamail.com"));
        assert!(is_disposable_email("a@yopmail.com."));
        for ok in [
            "a@yahoo.co.id",
            "a@outlook.com",
            "a@icloud.com",
            "a@proton.me",
            "a@kampus.ac.id",
            "a@xmailinatorx.co.id",
            "a@localhost",
            "tanpa-at",
        ] {
            assert!(!is_disposable_email(ok), "{ok} seharusnya lolos");
        }
        assert!(is_disposable_email("a@tempmail.com"));
        assert!(is_disposable_email("a@burnermail.io"));
        assert!(disposable_email_domains().len() > 10_000);

        assert!(validate_registration_password("123456").is_err());
        assert!(validate_registration_password("abcdefgh").is_err());
        assert!(validate_registration_password("12345678").is_err());
        assert!(validate_registration_password("Timu2026").is_ok());
    }
}
