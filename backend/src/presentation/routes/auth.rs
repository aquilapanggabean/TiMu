use axum::{
    extract::State,
    http::{header, HeaderMap, HeaderValue, StatusCode},
    Json,
};
use chrono::{Datelike, Utc};
use jsonwebtoken::{decode, decode_header, Algorithm, Validation};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::error::AppError;
use crate::infrastructure::auth::{
    email_otp::EmailOtpService,
    human_check::{
        is_disposable_email, validate_registration_password, AuthChallengeResponse,
        HumanVerificationInput,
    },
    refresh_tokens::{
        issue_refresh_token_tx, revoke_all_user_sessions_tx, revoke_single_token_family_tx,
        rotate_refresh_token_tx, REFRESH_SLIDING_DAYS,
    },
};
use crate::infrastructure::crypto::pii_cipher::{
    hash_canonical_email, hash_email, hash_sha256_hex,
};
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::{fetch_user_profile, schedule_job_tx, user_row_to_dto, UserRow},
};
use crate::presentation::dto::{
    AuthResponse, ForgotPasswordRequest, GoogleAuthRequest, LoginRequest, RegisterRequest,
    ResendEmailOtpRequest, ResetPasswordRequest, VerifyEmailOtpRequest,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::middleware::rate_limit::extract_client_ip_from_parts;
use crate::presentation::state::AppState;

const REFRESH_COOKIE_NAME: &str = "timu_rt";

#[derive(Debug, Deserialize)]
struct GoogleIdTokenClaims {
    email: String,
    email_verified: bool,
    name: Option<String>,
    picture: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RefreshResponse {
    pub token: String,
    pub expires_in_secs: i64,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OkStatusResponse {
    pub ok: bool,
    pub message: String,
}

fn build_refresh_cookie(raw_token: &str, is_prod: bool) -> Result<HeaderValue, AppError> {
    let secure_attr = if is_prod { "; Secure" } else { "" };
    let max_age_secs = REFRESH_SLIDING_DAYS * 86_400;
    let val = format!(
        "{REFRESH_COOKIE_NAME}={raw_token}; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age={max_age_secs}{secure_attr}"
    );
    HeaderValue::from_str(&val).map_err(|e| AppError::internal(format!("Cookie build error: {e}")))
}

fn clear_refresh_cookie(is_prod: bool) -> Result<HeaderValue, AppError> {
    let secure_attr = if is_prod { "; Secure" } else { "" };
    let val = format!(
        "{REFRESH_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=0{secure_attr}"
    );
    HeaderValue::from_str(&val).map_err(|e| AppError::internal(format!("Cookie clear error: {e}")))
}

fn extract_refresh_cookie(headers: &HeaderMap) -> Option<String> {
    let cookie_hdr = headers.get(header::COOKIE)?.to_str().ok()?;
    for part in cookie_hdr.split(';') {
        let trimmed = part.trim();
        if let Some(val) = trimmed.strip_prefix(&format!("{REFRESH_COOKIE_NAME}=")) {
            let v = val.trim();
            if !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    None
}

fn extract_client_telemetry(
    headers: &HeaderMap,
    trust_cdn_headers: bool,
) -> (Option<String>, Option<String>) {
    let ua_hash = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .map(hash_sha256_hex);
    let ip = extract_client_ip_from_parts(headers, None, trust_cdn_headers);
    let ip_prefix = if ip == "unknown" {
        None
    } else {
        Some(hash_sha256_hex(&ip)[..16].to_string())
    };
    (ua_hash, ip_prefix)
}

fn enforce_origin_if_present(headers: &HeaderMap, allowed: &[String]) -> Result<(), AppError> {
    if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
        if !allowed.is_empty()
            && !allowed
                .iter()
                .any(|o| o.eq_ignore_ascii_case(origin.trim()))
        {
            return Err(AppError::forbidden(
                "Origin permintaan refresh tidak diizinkan.",
            ));
        }
    }
    Ok(())
}

async fn verify_google_id_token(
    state: &AppState,
    id_token: &str,
) -> Result<GoogleIdTokenClaims, AppError> {
    let header = decode_header(id_token)
        .map_err(|_| AppError::unauthorized("Header Google ID Token tidak valid."))?;
    let kid = header
        .kid
        .ok_or_else(|| AppError::unauthorized("Google ID Token tidak memiliki key ID (kid)."))?;

    let cid = state.config.google_client_id.as_deref().ok_or_else(|| {
        AppError::service_unavailable("Google OIDC belum dikonfigurasi pada server.")
    })?;

    let decoding_key = state.google_jwks.get_decoding_key(&kid).await?;

    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&["https://accounts.google.com", "accounts.google.com"]);
    validation.validate_exp = true;
    validation.set_audience(&[cid]);

    let token_data = decode::<GoogleIdTokenClaims>(id_token, &decoding_key, &validation)
        .map_err(|_| AppError::unauthorized("Verifikasi signature Google ID Token gagal."))?;

    if !token_data.claims.email_verified {
        return Err(AppError::forbidden(
            "Email akun Google belum terverifikasi.",
        ));
    }

    Ok(token_data.claims)
}

#[utoipa::path(
    get,
    path = "/api/auth/challenge",
    responses((status = 200, body = AuthChallengeResponse)),
    tag = "Auth"
)]
pub async fn get_auth_challenge(
    State(state): State<AppState>,
) -> Result<Json<AuthChallengeResponse>, AppError> {
    let mut challenge = state.human_check.issue_challenge();
    challenge.google_client_id = state.config.google_client_id.clone();
    Ok(Json(challenge))
}

#[utoipa::path(
    post,
    path = "/api/auth/register",
    request_body = RegisterRequest,
    responses((status = 201, body = AuthResponse), (status = 400), (status = 403), (status = 409), (status = 429)),
    tag = "Auth"
)]
pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RegisterRequest>,
) -> Result<(StatusCode, HeaderMap, Json<AuthResponse>), AppError> {
    let client_ip = extract_client_ip_from_parts(&headers, None, state.config.trust_cdn_ip_headers);
    state
        .human_check
        .verify_human(
            HumanVerificationInput {
                captcha_token: req.captcha_token.as_deref(),
                challenge_id: req.challenge_id.as_deref(),
                challenge_nonce: req.challenge_nonce.as_deref(),
                challenge_issued_at_ms: req.challenge_issued_at_ms,
                challenge_expires_at_ms: req.challenge_expires_at_ms,
                challenge_signature: req.challenge_signature.as_deref(),
                pow_nonce: req.pow_nonce.as_deref(),
                website_honeypot: req.website.as_deref(),
                remote_ip: Some(&client_ip),
            },
            true,
        )
        .await?;

    let full_name = req.full_name.trim();
    let email = req.email.trim().to_lowercase();
    if full_name.chars().count() < 2 {
        return Err(AppError::bad_request("Nama lengkap minimal 2 karakter."));
    }
    if !email.contains('@') || email.len() < 5 || !email.contains('.') {
        return Err(AppError::bad_request("Format email tidak valid."));
    }
    if is_disposable_email(&email) {
        return Err(AppError::bad_request(
            "Email sementara (disposable) tidak diizinkan. Gunakan alamat email permanen Anda.",
        ));
    }
    validate_registration_password(&req.password)?;

    let email_hash = hash_email(&email);
    let canonical_email_hash = hash_canonical_email(&email);
    let existing: Option<String> = sqlx::query_scalar(
        "SELECT id FROM users WHERE (email_hash = $1 OR canonical_email_hash = $2) AND erased_at IS NULL",
    )
    .bind(&email_hash)
    .bind(&canonical_email_hash)
    .fetch_optional(&state.db)
    .await?;
    if existing.is_some() {
        return Err(AppError::conflict(
            "Email atau alias email ini sudah terdaftar. Gunakan akun yang sudah ada.",
        ));
    }

    let role = match req.role.as_deref() {
        Some("employer") => "employer",
        _ => "talent",
    };
    let has_talent = role == "talent";
    let has_employer = role == "employer";

    let current_year = Utc::now().year();
    let easy_mode = role == "employer"
        && req
            .birth_year
            .map(|by| current_year - by >= 45)
            .unwrap_or(false);

    let user_id = format!("usr_{}", &Uuid::new_v4().simple().to_string()[..12]);
    let candidate_code = format!(
        "TM-{}",
        Uuid::new_v4().simple().to_string()[..6].to_uppercase()
    );
    let email_enc = state.pii_cipher.encrypt(&user_id, &email)?;
    let key_ver = state.pii_cipher.active_version();
    let pw_hash = state
        .password_service
        .hash_password(req.password.clone())
        .await?;

    let city = req
        .city
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Bandung");
    let tz = req
        .timezone
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("UTC+7");

    let (ua_hash, ip_prefix) =
        extract_client_telemetry(&headers, state.config.trust_cdn_ip_headers);
    let require_otp = state.email_otp.is_required();
    let mut tx = begin_financial_tx(&state.db).await?;
    sqlx::query(
        r#"
        INSERT INTO users (
            id, email_hash, canonical_email_hash, email_enc, password_hash, auth_provider, email_verified,
            full_name, active_mode, has_talent_profile, has_employer_profile,
            easy_mode, birth_year, city, timezone, pii_key_version
        ) VALUES ($1, $2, $3, $4, $5, 'local', false, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        "#,
    )
    .bind(&user_id)
    .bind(&email_hash)
    .bind(&canonical_email_hash)
    .bind(&email_enc)
    .bind(&pw_hash)
    .bind(full_name)
    .bind(role)
    .bind(has_talent)
    .bind(has_employer)
    .bind(easy_mode)
    .bind(req.birth_year)
    .bind(city)
    .bind(tz)
    .bind(key_ver)
    .execute(&mut *tx)
    .await?;

    let (_user_dek, user_dek_wrapped) = state.pii_cipher.generate_and_wrap_user_dek(&user_id)?;
    sqlx::query(
        "INSERT INTO user_pii_vault (user_id, user_dek_wrapped, key_version) VALUES ($1, $2, $3)",
    )
    .bind(&user_id)
    .bind(&user_dek_wrapped)
    .bind(key_ver as i32)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO talent_profiles (user_id, candidate_code, category, career_field)
        VALUES ($1, $2, 'Mahasiswa', 'Desain Grafis & Feed Medsos')
        "#,
    )
    .bind(&user_id)
    .bind(&candidate_code)
    .execute(&mut *tx)
    .await?;

    let biz_name = req
        .business_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Usaha Baru");
    let industry = req
        .industry
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("UMKM Lokal");
    // Grant starter employer tokens only for employer registrations when Email OTP is not required
    let initial_tokens = if has_employer && !require_otp {
        state.config.starter_employer_tokens
    } else {
        0
    };

    sqlx::query(
        r#"
        INSERT INTO employer_profiles (user_id, business_name, industry, city, timezone, token_balance)
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(&user_id)
    .bind(biz_name)
    .bind(industry)
    .bind(city)
    .bind(tz)
    .bind(initial_tokens)
    .execute(&mut *tx)
    .await?;

    if has_employer && initial_tokens > 0 {
        let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, 'Bonus Token UMKM Baru', 'starter_grant')",
        )
        .bind(&tl_id)
        .bind(&user_id)
        .bind(initial_tokens)
        .execute(&mut *tx)
        .await?;
    }

    if require_otp {
        let (otp_code, _expires) = EmailOtpService::create_otp_tx(&mut tx, &user_id).await?;
        append_audit_log(
            &mut tx,
            AuditLogInput {
                actor_user_id: Some(&user_id),
                actor_role: Some(role),
                entity_type: "user",
                entity_id: &user_id,
                action: "AUTH_REGISTER_PENDING_OTP",
                before_state: None,
                after_state: json!({ "role": role, "easyMode": easy_mode }),
            },
        )
        .await?;
        tx.commit().await?;

        let dev_otp_code = state
            .email_otp
            .send_otp_email(&email, full_name, &otp_code)
            .await?;
        let profile = fetch_user_profile(&state.db, &state.pii_cipher, &user_id).await?;
        return Ok((
            StatusCode::CREATED,
            HeaderMap::new(),
            Json(AuthResponse {
                token: String::new(),
                profile,
                requires_email_verification: true,
                message: Some(
                    "Kode verifikasi 6 digit telah dikirim ke email Anda. Masukkan kode untuk mengaktifkan akun & bonus Token."
                        .to_string(),
                ),
                dev_otp_code,
            }),
        ));
    }

    let (refresh_raw, family_id) =
        issue_refresh_token_tx(&mut tx, &user_id, ua_hash.as_deref(), ip_prefix.as_deref()).await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&user_id),
            actor_role: Some(role),
            entity_type: "user",
            entity_id: &user_id,
            action: "AUTH_REGISTER",
            before_state: None,
            after_state: json!({ "role": role, "easyMode": easy_mode }),
        },
    )
    .await?;

    tx.commit().await?;

    let profile = fetch_user_profile(&state.db, &state.pii_cipher, &user_id).await?;
    let token = state.issue_jwt(&user_id, false, 1, family_id)?;
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        build_refresh_cookie(&refresh_raw, state.config.app_env == "production")?,
    );
    Ok((
        StatusCode::CREATED,
        resp_headers,
        Json(AuthResponse {
            token,
            profile,
            requires_email_verification: false,
            message: None,
            dev_otp_code: None,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/auth/login",
    request_body = LoginRequest,
    responses((status = 200, body = AuthResponse), (status = 401)),
    tag = "Auth"
)]
pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<(HeaderMap, Json<AuthResponse>), AppError> {
    let client_ip = extract_client_ip_from_parts(&headers, None, state.config.trust_cdn_ip_headers);
    let has_human_payload = req.captcha_token.is_some()
        || req.challenge_id.is_some()
        || req.pow_nonce.is_some()
        || req
            .website
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);
    if has_human_payload || state.config.app_env == "production" {
        state
            .human_check
            .verify_human(
                HumanVerificationInput {
                    captcha_token: req.captcha_token.as_deref(),
                    challenge_id: req.challenge_id.as_deref(),
                    challenge_nonce: req.challenge_nonce.as_deref(),
                    challenge_issued_at_ms: req.challenge_issued_at_ms,
                    challenge_expires_at_ms: req.challenge_expires_at_ms,
                    challenge_signature: req.challenge_signature.as_deref(),
                    pow_nonce: req.pow_nonce.as_deref(),
                    website_honeypot: req.website.as_deref(),
                    remote_ip: Some(&client_ip),
                },
                false,
            )
            .await?;
    }

    let email_hash = hash_email(&req.email);
    let canonical_email_hash = hash_canonical_email(&req.email);
    state
        .human_check
        .check_login_lockout(&canonical_email_hash)
        .await?;
    let user_opt: Option<(UserRow, i32, bool, Option<chrono::DateTime<chrono::Utc>>)> = {
        #[derive(sqlx::FromRow)]
        struct LoginUserRow {
            id: String,
            email_enc: Vec<u8>,
            password_hash: Option<String>,
            auth_provider: String,
            email_verified: bool,
            full_name: String,
            avatar_url: String,
            active_mode: String,
            platform_role: String,
            has_talent_profile: bool,
            has_employer_profile: bool,
            easy_mode: bool,
            country_code: String,
            city: String,
            lat: f64,
            lng: f64,
            timezone: String,
            preferred_currency: String,
            preferred_locale: String,
            theme_preference: String,
            created_at: chrono::DateTime<Utc>,
            token_version: i32,
            erased_at: Option<chrono::DateTime<Utc>>,
        }

        let r: Option<LoginUserRow> = sqlx::query_as(
            r#"
            SELECT id, email_enc, password_hash, auth_provider, email_verified, full_name, avatar_url,
                   active_mode, platform_role, has_talent_profile, has_employer_profile, easy_mode,
                   country_code, city, lat, lng, timezone, preferred_currency,
                   preferred_locale, theme_preference, created_at, token_version, erased_at
            FROM users
            WHERE email_hash = $1 OR canonical_email_hash = $2
            ORDER BY (email_hash = $1) DESC
            LIMIT 1
            "#,
        )
        .bind(&email_hash)
        .bind(&canonical_email_hash)
        .fetch_optional(&state.db)
        .await?;

        r.map(|row| {
            let tv = row.token_version;
            let ev = row.email_verified;
            let er = row.erased_at;
            (
                UserRow {
                    id: row.id,
                    email_enc: row.email_enc,
                    password_hash: row.password_hash,
                    auth_provider: row.auth_provider,
                    full_name: row.full_name,
                    avatar_url: row.avatar_url,
                    active_mode: row.active_mode,
                    platform_role: row.platform_role,
                    has_talent_profile: row.has_talent_profile,
                    has_employer_profile: row.has_employer_profile,
                    easy_mode: row.easy_mode,
                    country_code: row.country_code,
                    city: row.city,
                    lat: row.lat,
                    lng: row.lng,
                    timezone: row.timezone,
                    preferred_currency: row.preferred_currency,
                    preferred_locale: row.preferred_locale,
                    theme_preference: row.theme_preference,
                    created_at: row.created_at,
                },
                tv,
                ev,
                er,
            )
        })
    };

    if let Some((_, _, _, Some(_))) = &user_opt {
        return Err(AppError::unauthorized("Akun ini telah dihapus."));
    }

    let stored_pw = user_opt
        .as_ref()
        .and_then(|(u, _, _, _)| u.password_hash.clone());
    let (valid, needs_rehash) = state
        .password_service
        .verify_password(req.password.clone(), stored_pw)
        .await?;

    let Some((user, token_version, email_verified, _)) = user_opt else {
        state
            .human_check
            .record_login_failure(&canonical_email_hash)
            .await;
        return Err(AppError::unauthorized("Email atau kata sandi salah."));
    };

    if user.password_hash.is_none() {
        state
            .human_check
            .record_login_failure(&canonical_email_hash)
            .await;
        return Err(AppError::unauthorized("Email atau kata sandi salah."));
    }

    if !valid {
        state
            .human_check
            .record_login_failure(&canonical_email_hash)
            .await;
        return Err(AppError::unauthorized("Email atau kata sandi salah."));
    }

    state
        .human_check
        .clear_login_failures(&canonical_email_hash)
        .await;

    // Require verified email before issuing session when Email OTP is active
    if state.email_otp.is_required() && !email_verified && user.auth_provider == "local" {
        let profile = user_row_to_dto(&user, &state.pii_cipher)?;
        let mut dev_otp_code = None;
        let mut tx = begin_financial_tx(&state.db).await?;
        if let Ok((code, _)) = EmailOtpService::create_otp_tx(&mut tx, &user.id).await {
            tx.commit().await?;
            dev_otp_code = state
                .email_otp
                .send_otp_email(&profile.email, &profile.full_name, &code)
                .await
                .ok()
                .flatten();
        }
        return Ok((
            HeaderMap::new(),
            Json(AuthResponse {
                token: String::new(),
                profile,
                requires_email_verification: true,
                message: Some(
                    "Email akun Anda belum diverifikasi. Masukkan kode OTP 6 digit yang dikirim ke email Anda."
                        .to_string(),
                ),
                dev_otp_code,
            }),
        ));
    }

    // Transparent async rehash if cost parameters increased
    if needs_rehash {
        if let Ok(upgraded_hash) = state.password_service.hash_password(req.password).await {
            let _ = sqlx::query(
                "UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2",
            )
            .bind(&upgraded_hash)
            .bind(&user.id)
            .execute(&state.db)
            .await;
        }
    }

    let (ua_hash, ip_prefix) =
        extract_client_telemetry(&headers, state.config.trust_cdn_ip_headers);
    let mut tx = state.db.begin().await?;
    let mut user = user;
    if state.config.app_env != "production"
        && user.platform_role != "admin"
        && state
            .config
            .admin_bootstrap_emails
            .iter()
            .any(|e| e == &req.email.trim().to_ascii_lowercase())
    {
        sqlx::query("UPDATE users SET platform_role = 'admin', updated_at = NOW() WHERE id = $1")
            .bind(&user.id)
            .execute(&mut *tx)
            .await?;
        user.platform_role = "admin".to_string();
    }
    let (refresh_raw, family_id) =
        issue_refresh_token_tx(&mut tx, &user.id, ua_hash.as_deref(), ip_prefix.as_deref()).await?;
    tx.commit().await?;

    let profile = user_row_to_dto(&user, &state.pii_cipher)?;
    let token = state.issue_jwt(&user.id, true, token_version, family_id)?;
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        build_refresh_cookie(&refresh_raw, state.config.app_env == "production")?,
    );
    Ok((
        resp_headers,
        Json(AuthResponse {
            token,
            profile,
            requires_email_verification: false,
            message: None,
            dev_otp_code: None,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/auth/verify-email",
    request_body = VerifyEmailOtpRequest,
    responses((status = 200, body = AuthResponse), (status = 400), (status = 429)),
    tag = "Auth"
)]
pub async fn verify_email_otp(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<VerifyEmailOtpRequest>,
) -> Result<(HeaderMap, Json<AuthResponse>), AppError> {
    let email = req.email.trim().to_lowercase();
    let code = req.code.trim();
    if !email.contains('@') || code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::bad_request(
            "Masukkan email valid dan kode OTP 6 digit angka.",
        ));
    }

    let email_hash = hash_email(&email);
    let canonical_hash = hash_canonical_email(&email);
    let (ua_hash, ip_prefix) =
        extract_client_telemetry(&headers, state.config.trust_cdn_ip_headers);

    let mut tx = begin_financial_tx(&state.db).await?;
    let user_row: Option<(String, bool, bool, i32)> = sqlx::query_as(
        r#"
        SELECT id, email_verified, has_employer_profile, token_version
        FROM users
        WHERE (email_hash = $1 OR canonical_email_hash = $2) AND erased_at IS NULL
        ORDER BY (email_hash = $1) DESC
        LIMIT 1
        FOR UPDATE
        "#,
    )
    .bind(&email_hash)
    .bind(&canonical_hash)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((user_id, already_verified, has_employer, token_version)) = user_row else {
        return Err(AppError::bad_request(
            "Kode OTP tidak valid atau sudah kedaluwarsa.",
        ));
    };

    if !already_verified {
        #[derive(sqlx::FromRow)]
        struct OtpRow {
            id: String,
            otp_hash: String,
            attempts: i32,
            max_attempts: i32,
            expires_at: chrono::DateTime<Utc>,
        }

        let otp_opt: Option<OtpRow> = sqlx::query_as(
            r#"
            SELECT id, otp_hash, attempts, max_attempts, expires_at
            FROM email_verification_otps
            WHERE user_id = $1 AND id LIKE 'otp_%' AND consumed_at IS NULL
            ORDER BY created_at DESC
            LIMIT 1
            FOR UPDATE
            "#,
        )
        .bind(&user_id)
        .fetch_optional(&mut *tx)
        .await?;

        let Some(otp) = otp_opt else {
            return Err(AppError::bad_request(
                "Tidak ada kode OTP aktif. Klik 'Kirim Ulang Kode' untuk mendapatkan kode baru.",
            ));
        };

        if Utc::now() > otp.expires_at {
            sqlx::query("UPDATE email_verification_otps SET consumed_at = NOW() WHERE id = $1")
                .bind(&otp.id)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            return Err(AppError::bad_request(
                "Kode OTP telah kedaluwarsa (lebih dari 10 menit). Silakan minta kode baru.",
            ));
        }

        if otp.attempts >= otp.max_attempts {
            return Err(AppError::too_many_requests(
                "Terlalu banyak salah memasukkan kode OTP. Klik 'Kirim Ulang Kode' untuk kode baru.",
            ));
        }

        if !EmailOtpService::verify_otp_hash(&user_id, code, &otp.otp_hash) {
            sqlx::query("UPDATE email_verification_otps SET attempts = attempts + 1 WHERE id = $1")
                .bind(&otp.id)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            let remaining = (otp.max_attempts - (otp.attempts + 1)).max(0);
            return Err(AppError::bad_request(format!(
                "Kode OTP salah. Sisa percobaan: {remaining} kali."
            )));
        }

        sqlx::query("UPDATE email_verification_otps SET consumed_at = NOW() WHERE id = $1")
            .bind(&otp.id)
            .execute(&mut *tx)
            .await?;

        sqlx::query("UPDATE users SET email_verified = true, updated_at = NOW() WHERE id = $1")
            .bind(&user_id)
            .execute(&mut *tx)
            .await?;

        // Grant starter employer tokens ONLY after real email ownership is verified (idempotent)
        let starter = state.config.starter_employer_tokens;
        if has_employer && starter > 0 {
            let already_granted: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM token_ledger WHERE employer_id = $1 AND reference_id = 'starter_grant')",
            )
            .bind(&user_id)
            .fetch_one(&mut *tx)
            .await?;

            if !already_granted {
                sqlx::query(
                    "UPDATE employer_profiles SET token_balance = token_balance + $1 WHERE user_id = $2",
                )
                .bind(starter)
                .bind(&user_id)
                .execute(&mut *tx)
                .await?;

                let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
                sqlx::query(
                    "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, 'Bonus Token UMKM Baru (Email Terverifikasi)', 'starter_grant')",
                )
                .bind(&tl_id)
                .bind(&user_id)
                .bind(starter)
                .execute(&mut *tx)
                .await?;
            }
        }

        append_audit_log(
            &mut tx,
            AuditLogInput {
                actor_user_id: Some(&user_id),
                actor_role: Some("user"),
                entity_type: "user",
                entity_id: &user_id,
                action: "AUTH_EMAIL_VERIFIED_OTP",
                before_state: Some(json!({ "emailVerified": false })),
                after_state: json!({ "emailVerified": true }),
            },
        )
        .await?;
    }

    let (refresh_raw, family_id) =
        issue_refresh_token_tx(&mut tx, &user_id, ua_hash.as_deref(), ip_prefix.as_deref()).await?;
    tx.commit().await?;

    let profile = fetch_user_profile(&state.db, &state.pii_cipher, &user_id).await?;
    let token = state.issue_jwt(&user_id, true, token_version, family_id)?;
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        build_refresh_cookie(&refresh_raw, state.config.app_env == "production")?,
    );
    Ok((
        resp_headers,
        Json(AuthResponse {
            token,
            profile,
            requires_email_verification: false,
            message: Some("Email berhasil diverifikasi! Akun Anda kini aktif.".to_string()),
            dev_otp_code: None,
        }),
    ))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResendOtpResponse {
    pub ok: bool,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dev_otp_code: Option<String>,
}

#[utoipa::path(
    post,
    path = "/api/auth/resend-otp",
    request_body = ResendEmailOtpRequest,
    responses((status = 200, body = ResendOtpResponse), (status = 400), (status = 429)),
    tag = "Auth"
)]
pub async fn resend_email_otp(
    State(state): State<AppState>,
    Json(req): Json<ResendEmailOtpRequest>,
) -> Result<Json<ResendOtpResponse>, AppError> {
    let email = req.email.trim().to_lowercase();
    if !email.contains('@') {
        return Err(AppError::bad_request("Format email tidak valid."));
    }
    let email_hash = hash_email(&email);
    let canonical_hash = hash_canonical_email(&email);

    let mut tx = begin_financial_tx(&state.db).await?;
    let row: Option<(String, String, Vec<u8>, bool)> = sqlx::query_as(
        r#"
        SELECT id, full_name, email_enc, email_verified
        FROM users
        WHERE (email_hash = $1 OR canonical_email_hash = $2) AND erased_at IS NULL
        ORDER BY (email_hash = $1) DESC
        LIMIT 1
        FOR UPDATE
        "#,
    )
    .bind(&email_hash)
    .bind(&canonical_hash)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((user_id, full_name, email_enc, email_verified)) = row else {
        return Ok(Json(ResendOtpResponse {
            ok: true,
            message: "Jika email terdaftar dan belum diverifikasi, kode OTP baru telah dikirim."
                .to_string(),
            dev_otp_code: None,
        }));
    };

    if email_verified {
        return Ok(Json(ResendOtpResponse {
            ok: true,
            message: "Email Anda sudah terverifikasi. Silakan langsung masuk.".to_string(),
            dev_otp_code: None,
        }));
    }

    let (code, _) = EmailOtpService::create_otp_tx(&mut tx, &user_id).await?;
    tx.commit().await?;

    let real_email = state
        .pii_cipher
        .decrypt(&user_id, &email_enc)
        .unwrap_or(email);
    let dev_otp_code = state
        .email_otp
        .send_otp_email(&real_email, &full_name, &code)
        .await?;

    Ok(Json(ResendOtpResponse {
        ok: true,
        message: "Kode OTP baru (6 digit) telah dikirim ke email Anda.".to_string(),
        dev_otp_code,
    }))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BasicAuthMessageResponse {
    pub ok: bool,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dev_otp_code: Option<String>,
}

#[utoipa::path(
    post,
    path = "/api/auth/forgot-password",
    request_body = ForgotPasswordRequest,
    responses((status = 200, body = BasicAuthMessageResponse), (status = 400), (status = 429)),
    tag = "Auth"
)]
pub async fn forgot_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<ForgotPasswordRequest>,
) -> Result<Json<BasicAuthMessageResponse>, AppError> {
    let client_ip = extract_client_ip_from_parts(&headers, None, state.config.trust_cdn_ip_headers);
    let has_human_payload = req.captcha_token.is_some()
        || req.challenge_id.is_some()
        || req.pow_nonce.is_some()
        || req
            .website
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);
    if has_human_payload || state.config.app_env == "production" {
        state
            .human_check
            .verify_human(
                HumanVerificationInput {
                    captcha_token: req.captcha_token.as_deref(),
                    challenge_id: req.challenge_id.as_deref(),
                    challenge_nonce: req.challenge_nonce.as_deref(),
                    challenge_issued_at_ms: req.challenge_issued_at_ms,
                    challenge_expires_at_ms: req.challenge_expires_at_ms,
                    challenge_signature: req.challenge_signature.as_deref(),
                    pow_nonce: req.pow_nonce.as_deref(),
                    website_honeypot: req.website.as_deref(),
                    remote_ip: Some(&client_ip),
                },
                false,
            )
            .await?;
    }

    let email = req.email.trim().to_lowercase();
    if !email.contains('@') {
        return Err(AppError::bad_request("Format email tidak valid."));
    }
    let email_hash = hash_email(&email);
    let canonical_hash = hash_canonical_email(&email);

    let mut tx = begin_financial_tx(&state.db).await?;
    let row: Option<(String, String, Vec<u8>)> = sqlx::query_as(
        r#"
        SELECT id, full_name, email_enc
        FROM users
        WHERE (email_hash = $1 OR canonical_email_hash = $2) AND erased_at IS NULL
        ORDER BY (email_hash = $1) DESC
        LIMIT 1
        FOR UPDATE
        "#,
    )
    .bind(&email_hash)
    .bind(&canonical_hash)
    .fetch_optional(&mut *tx)
    .await?;

    let generic_msg =
        "Jika email terdaftar di TiMu, kode reset kata sandi 6 digit telah dikirim.".to_string();

    let Some((user_id, full_name, email_enc)) = row else {
        return Ok(Json(BasicAuthMessageResponse {
            ok: true,
            message: generic_msg,
            dev_otp_code: None,
        }));
    };

    let (code, _) = EmailOtpService::create_reset_otp_tx(&mut tx, &user_id).await?;
    tx.commit().await?;

    let real_email = state
        .pii_cipher
        .decrypt(&user_id, &email_enc)
        .unwrap_or(email);
    let dev_otp_code = state
        .email_otp
        .send_reset_otp_email(&real_email, &full_name, &code)
        .await?;

    Ok(Json(BasicAuthMessageResponse {
        ok: true,
        message: generic_msg,
        dev_otp_code,
    }))
}

#[utoipa::path(
    post,
    path = "/api/auth/reset-password",
    request_body = ResetPasswordRequest,
    responses((status = 200, body = BasicAuthMessageResponse), (status = 400), (status = 429)),
    tag = "Auth"
)]
pub async fn reset_password(
    State(state): State<AppState>,
    Json(req): Json<ResetPasswordRequest>,
) -> Result<Json<BasicAuthMessageResponse>, AppError> {
    let email = req.email.trim().to_lowercase();
    let code = req.code.trim();
    if !email.contains('@') {
        return Err(AppError::bad_request("Format email tidak valid."));
    }
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::bad_request(
            "Kode reset wajib berupa 6 digit angka.",
        ));
    }
    validate_registration_password(&req.new_password)?;

    let email_hash = hash_email(&email);
    let canonical_hash = hash_canonical_email(&email);

    let mut tx = begin_financial_tx(&state.db).await?;
    let user_id_opt: Option<String> = sqlx::query_scalar(
        r#"
        SELECT id
        FROM users
        WHERE (email_hash = $1 OR canonical_email_hash = $2) AND erased_at IS NULL
        ORDER BY (email_hash = $1) DESC
        LIMIT 1
        FOR UPDATE
        "#,
    )
    .bind(&email_hash)
    .bind(&canonical_hash)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(user_id) = user_id_opt else {
        return Err(AppError::bad_request(
            "Kode reset tidak valid atau sudah kedaluwarsa.",
        ));
    };

    #[derive(sqlx::FromRow)]
    struct ResetOtpRow {
        id: String,
        otp_hash: String,
        attempts: i32,
        max_attempts: i32,
        expires_at: chrono::DateTime<Utc>,
    }

    let otp_opt: Option<ResetOtpRow> = sqlx::query_as(
        r#"
        SELECT id, otp_hash, attempts, max_attempts, expires_at
        FROM email_verification_otps
        WHERE user_id = $1 AND id LIKE 'rst_%' AND consumed_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
        "#,
    )
    .bind(&user_id)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(otp) = otp_opt else {
        return Err(AppError::bad_request(
            "Tidak ada kode reset aktif. Silakan minta kode baru.",
        ));
    };

    if Utc::now() > otp.expires_at {
        sqlx::query("UPDATE email_verification_otps SET consumed_at = NOW() WHERE id = $1")
            .bind(&otp.id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(AppError::bad_request(
            "Kode reset telah kedaluwarsa (lebih dari 10 menit). Silakan minta kode baru.",
        ));
    }

    if otp.attempts >= otp.max_attempts {
        return Err(AppError::too_many_requests(
            "Terlalu banyak salah memasukkan kode reset. Silakan minta kode baru.",
        ));
    }

    if !EmailOtpService::verify_reset_otp_hash(&user_id, code, &otp.otp_hash) {
        sqlx::query("UPDATE email_verification_otps SET attempts = attempts + 1 WHERE id = $1")
            .bind(&otp.id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        let remaining = (otp.max_attempts - (otp.attempts + 1)).max(0);
        return Err(AppError::bad_request(format!(
            "Kode reset salah. Sisa percobaan: {remaining} kali."
        )));
    }

    let new_hash = state
        .password_service
        .hash_password(req.new_password)
        .await?;

    sqlx::query("UPDATE email_verification_otps SET consumed_at = NOW() WHERE id = $1")
        .bind(&otp.id)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "UPDATE users SET password_hash = $1, email_verified = true, updated_at = NOW() WHERE id = $2",
    )
    .bind(&new_hash)
    .bind(&user_id)
    .execute(&mut *tx)
    .await?;

    revoke_all_user_sessions_tx(&mut tx, &user_id, "password_reset_otp").await?;
    state
        .human_check
        .clear_login_failures(&canonical_hash)
        .await;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&user_id),
            actor_role: Some("user"),
            entity_type: "user",
            entity_id: &user_id,
            action: "AUTH_PASSWORD_RESET_OTP",
            before_state: None,
            after_state: json!({ "passwordReset": true, "sessionsRevoked": true }),
        },
    )
    .await?;

    tx.commit().await?;

    Ok(Json(BasicAuthMessageResponse {
        ok: true,
        message: "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda."
            .to_string(),
        dev_otp_code: None,
    }))
}

#[utoipa::path(
    post,
    path = "/api/auth/google",
    request_body = GoogleAuthRequest,
    responses((status = 200, body = AuthResponse), (status = 400), (status = 401), (status = 403)),
    tag = "Auth"
)]
pub async fn google_auth(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<GoogleAuthRequest>,
) -> Result<(HeaderMap, Json<AuthResponse>), AppError> {
    let require_jwks = !state.config.allow_demo_session
        || state.config.app_env == "production"
        || state.config.google_client_id.is_some();

    let (email, verified_name, verified_picture, verified_by_oidc) =
        if let Some(ref id_tok) = req.id_token {
            let claims = verify_google_id_token(&state, id_tok).await?;
            (
                claims.email.trim().to_lowercase(),
                claims.name,
                claims.picture,
                true,
            )
        } else if !require_jwks {
            let fallback_email = req
                .email
                .as_deref()
                .map(|e| e.trim().to_lowercase())
                .unwrap_or_default();
            if !fallback_email.contains('@') {
                return Err(AppError::bad_request("Email Google tidak valid."));
            }
            (fallback_email, None, None, false)
        } else {
            return Err(AppError::unauthorized(
                "idToken Google OIDC wajib disertakan untuk verifikasi JWKS.",
            ));
        };

    if !email.contains('@') {
        return Err(AppError::bad_request("Email Google tidak valid."));
    }
    let email_hash = hash_email(&email);
    let existing: Option<(UserRow, bool, i32)> = {
        #[derive(sqlx::FromRow)]
        struct GoogleExistingRow {
            id: String,
            email_enc: Vec<u8>,
            password_hash: Option<String>,
            auth_provider: String,
            full_name: String,
            avatar_url: String,
            active_mode: String,
            platform_role: String,
            has_talent_profile: bool,
            has_employer_profile: bool,
            easy_mode: bool,
            country_code: String,
            city: String,
            lat: f64,
            lng: f64,
            timezone: String,
            preferred_currency: String,
            preferred_locale: String,
            theme_preference: String,
            created_at: chrono::DateTime<Utc>,
            email_verified: bool,
            token_version: i32,
        }

        let r: Option<GoogleExistingRow> = sqlx::query_as(
            r#"
            SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
                   active_mode, platform_role, has_talent_profile, has_employer_profile, easy_mode,
                   country_code, city, lat, lng, timezone, preferred_currency,
                   preferred_locale, theme_preference, created_at, email_verified, token_version
            FROM users WHERE email_hash = $1 AND erased_at IS NULL
            "#,
        )
        .bind(&email_hash)
        .fetch_optional(&state.db)
        .await?;

        r.map(|row| {
            let ev = row.email_verified;
            let tv = row.token_version;
            (
                UserRow {
                    id: row.id,
                    email_enc: row.email_enc,
                    password_hash: row.password_hash,
                    auth_provider: row.auth_provider,
                    full_name: row.full_name,
                    avatar_url: row.avatar_url,
                    active_mode: row.active_mode,
                    platform_role: row.platform_role,
                    has_talent_profile: row.has_talent_profile,
                    has_employer_profile: row.has_employer_profile,
                    easy_mode: row.easy_mode,
                    country_code: row.country_code,
                    city: row.city,
                    lat: row.lat,
                    lng: row.lng,
                    timezone: row.timezone,
                    preferred_currency: row.preferred_currency,
                    preferred_locale: row.preferred_locale,
                    theme_preference: row.theme_preference,
                    created_at: row.created_at,
                },
                ev,
                tv,
            )
        })
    };

    let (ua_hash, ip_prefix) =
        extract_client_telemetry(&headers, state.config.trust_cdn_ip_headers);

    if let Some((mut user, was_email_verified, mut token_version)) = existing {
        if !verified_by_oidc && user.auth_provider != "demo" {
            return Err(AppError::unauthorized(
                "Akun terdaftar memerlukan verifikasi Google OIDC idToken.",
            ));
        }

        let mut tx = begin_financial_tx(&state.db).await?;
        if verified_by_oidc && user.auth_provider == "local" && !was_email_verified {
            // Reclaim unverified local registration to prevent pre-account takeover
            sqlx::query(
                "UPDATE users SET password_hash = NULL, auth_provider = 'google', email_verified = true, updated_at = NOW() WHERE id = $1",
            )
            .bind(&user.id)
            .execute(&mut *tx)
            .await?;
            revoke_all_user_sessions_tx(&mut tx, &user.id, "google_oidc_reclaim_unverified_local")
                .await?;
            token_version = sqlx::query_scalar("SELECT token_version FROM users WHERE id = $1")
                .bind(&user.id)
                .fetch_one(&mut *tx)
                .await?;
            user.auth_provider = "google".to_string();
            user.password_hash = None;
        }
        if verified_by_oidc
            && user.platform_role != "admin"
            && state
                .config
                .admin_bootstrap_emails
                .iter()
                .any(|e| e == &email)
        {
            sqlx::query(
                "UPDATE users SET platform_role = 'admin', updated_at = NOW() WHERE id = $1",
            )
            .bind(&user.id)
            .execute(&mut *tx)
            .await?;
            user.platform_role = "admin".to_string();
        }
        let (refresh_raw, family_id) =
            issue_refresh_token_tx(&mut tx, &user.id, ua_hash.as_deref(), ip_prefix.as_deref())
                .await?;
        tx.commit().await?;

        let profile = user_row_to_dto(&user, &state.pii_cipher)?;
        let token = state.issue_jwt(&user.id, true, token_version, family_id)?;
        let mut resp_headers = HeaderMap::new();
        resp_headers.insert(
            header::SET_COOKIE,
            build_refresh_cookie(&refresh_raw, state.config.app_env == "production")?,
        );
        return Ok((
            resp_headers,
            Json(AuthResponse {
                token,
                profile,
                requires_email_verification: false,
                message: None,
                dev_otp_code: None,
            }),
        ));
    }

    let role = match req.role.as_deref() {
        Some("employer") => "employer",
        _ => "talent",
    };
    let current_year = Utc::now().year();
    let easy_mode = role == "employer"
        && req
            .birth_year
            .map(|by| current_year - by >= 45)
            .unwrap_or(false);

    let user_id = format!("usr_{}", &Uuid::new_v4().simple().to_string()[..12]);
    let candidate_code = format!(
        "TM-{}",
        Uuid::new_v4().simple().to_string()[..6].to_uppercase()
    );
    let email_enc = state.pii_cipher.encrypt(&user_id, &email)?;
    let key_ver = state.pii_cipher.active_version();
    let full_name = verified_name
        .as_deref()
        .or(req.full_name.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("TIMU Member");
    let avatar_url = verified_picture
        .as_deref()
        .or(req.avatar_url.as_deref())
        .unwrap_or("");

    let canonical_email_hash = hash_canonical_email(&email);
    let mut tx = begin_financial_tx(&state.db).await?;
    sqlx::query(
        r#"
        INSERT INTO users (
            id, email_hash, canonical_email_hash, email_enc, auth_provider, email_verified,
            full_name, avatar_url, active_mode, has_talent_profile, has_employer_profile,
            easy_mode, birth_year, pii_key_version
        ) VALUES ($1, $2, $3, $4, 'google', true, $5, $6, $7, $8, $9, $10, $11, $12)
        "#,
    )
    .bind(&user_id)
    .bind(&email_hash)
    .bind(&canonical_email_hash)
    .bind(&email_enc)
    .bind(full_name)
    .bind(avatar_url)
    .bind(role)
    .bind(role == "talent")
    .bind(role == "employer")
    .bind(easy_mode)
    .bind(req.birth_year)
    .bind(key_ver)
    .execute(&mut *tx)
    .await?;

    let (_user_dek, user_dek_wrapped) = state.pii_cipher.generate_and_wrap_user_dek(&user_id)?;
    sqlx::query(
        "INSERT INTO user_pii_vault (user_id, user_dek_wrapped, key_version) VALUES ($1, $2, $3)",
    )
    .bind(&user_id)
    .bind(&user_dek_wrapped)
    .bind(key_ver as i32)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO talent_profiles (user_id, candidate_code, category, career_field) VALUES ($1, $2, 'Mahasiswa', 'Desain Grafis & Feed Medsos')",
    )
    .bind(&user_id)
    .bind(&candidate_code)
    .execute(&mut *tx)
    .await?;
    let google_initial_tokens = if role == "employer" {
        state.config.starter_employer_tokens
    } else {
        0
    };
    sqlx::query(
        "INSERT INTO employer_profiles (user_id, business_name, industry, city, token_balance) VALUES ($1, 'Usaha UMKM', 'UMKM Lokal', 'Bandung', $2)",
    )
    .bind(&user_id)
    .bind(google_initial_tokens)
    .execute(&mut *tx)
    .await?;

    if google_initial_tokens > 0 {
        let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, 'Bonus Token UMKM Baru', 'starter_grant')",
        )
        .bind(&tl_id)
        .bind(&user_id)
        .bind(google_initial_tokens)
        .execute(&mut *tx)
        .await?;
    }

    if verified_by_oidc
        && state
            .config
            .admin_bootstrap_emails
            .iter()
            .any(|e| e == &email)
    {
        sqlx::query("UPDATE users SET platform_role = 'admin', updated_at = NOW() WHERE id = $1")
            .bind(&user_id)
            .execute(&mut *tx)
            .await?;
    }

    let (refresh_raw, family_id) =
        issue_refresh_token_tx(&mut tx, &user_id, ua_hash.as_deref(), ip_prefix.as_deref()).await?;

    tx.commit().await?;

    let profile = fetch_user_profile(&state.db, &state.pii_cipher, &user_id).await?;
    let token = state.issue_jwt(&user_id, true, 1, family_id)?;
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        build_refresh_cookie(&refresh_raw, state.config.app_env == "production")?,
    );
    Ok((
        resp_headers,
        Json(AuthResponse {
            token,
            profile,
            requires_email_verification: false,
            message: None,
            dev_otp_code: None,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/auth/refresh",
    responses((status = 200, body = RefreshResponse), (status = 401), (status = 409)),
    tag = "Auth"
)]
pub async fn refresh_token(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<(HeaderMap, Json<RefreshResponse>), AppError> {
    enforce_origin_if_present(&headers, &state.config.cors_allowed_origins)?;
    let raw_cookie = extract_refresh_cookie(&headers)
        .ok_or_else(|| AppError::unauthorized("Cookie sesi refresh tidak ditemukan."))?;
    let (ua_hash, ip_prefix) =
        extract_client_telemetry(&headers, state.config.trust_cdn_ip_headers);

    let mut tx = begin_financial_tx(&state.db).await?;
    let (user_id, new_raw, family_id, token_version) = match rotate_refresh_token_tx(
        &mut tx,
        &raw_cookie,
        ua_hash.as_deref(),
        ip_prefix.as_deref(),
    )
    .await
    {
        Ok(res) => res,
        Err(err) => {
            // Preserve family revocation writes on reuse detection!
            let _ = tx.commit().await;
            return Err(err);
        }
    };
    tx.commit().await?;

    let token = state.issue_jwt(&user_id, true, token_version, family_id)?;
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        build_refresh_cookie(&new_raw, state.config.app_env == "production")?,
    );
    resp_headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, private"),
    );

    Ok((
        resp_headers,
        Json(RefreshResponse {
            token,
            expires_in_secs: state.config.jwt_access_ttl_secs,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/auth/logout",
    responses((status = 200, body = OkStatusResponse)),
    tag = "Auth"
)]
pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<(HeaderMap, Json<OkStatusResponse>), AppError> {
    enforce_origin_if_present(&headers, &state.config.cors_allowed_origins)?;
    if let Some(raw_cookie) = extract_refresh_cookie(&headers) {
        let mut tx = state.db.begin().await?;
        let _ = revoke_single_token_family_tx(&mut tx, &raw_cookie, None, "user_logout").await;
        tx.commit().await?;
    }

    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        clear_refresh_cookie(state.config.app_env == "production")?,
    );
    Ok((
        resp_headers,
        Json(OkStatusResponse {
            ok: true,
            message: "Berhasil keluar dari sesi ini.".to_string(),
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/auth/logout-all",
    responses((status = 200, body = OkStatusResponse), (status = 401)),
    tag = "Auth"
)]
pub async fn logout_all(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<(HeaderMap, Json<OkStatusResponse>), AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;
    revoke_all_user_sessions_tx(&mut tx, &auth.user_id, "user_logout_all").await?;
    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("user"),
            entity_type: "auth_session",
            entity_id: &auth.user_id,
            action: "LOGOUT_ALL_DEVICES",
            before_state: None,
            after_state: json!({ "revokedAll": true }),
        },
    )
    .await?;
    tx.commit().await?;

    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        clear_refresh_cookie(state.config.app_env == "production")?,
    );
    Ok((
        resp_headers,
        Json(OkStatusResponse {
            ok: true,
            message: "Seluruh sesi di semua perangkat telah dicabut.".to_string(),
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/account/erasure",
    responses((status = 200, body = OkStatusResponse), (status = 403), (status = 409)),
    tag = "Privacy"
)]
pub async fn erase_account_uu_pdp(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<(HeaderMap, Json<OkStatusResponse>), AppError> {
    if auth.is_demo_session {
        return Err(AppError::forbidden(
            "Penghapusan akun UU PDP hanya berlaku untuk akun terdaftar (JWT).",
        ));
    }

    let mut tx = begin_financial_tx(&state.db).await?;

    // Guard 1: Lock user row & forbid if active/disputed contracts, open funded opportunities, or pending payments exist
    let active_user: Option<String> =
        sqlx::query_scalar("SELECT id FROM users WHERE id = $1 AND erased_at IS NULL FOR UPDATE")
            .bind(&auth.user_id)
            .fetch_optional(&mut *tx)
            .await?;
    if active_user.is_none() {
        return Err(AppError::unauthorized(
            "Akun tidak aktif atau telah dihapus.",
        ));
    }

    let has_active_contract: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM escrow_contracts
            WHERE (employer_id = $1 OR talent_id = $1)
              AND escrow_status IN ('pending_funding', 'funded', 'deliverable_submitted', 'revision_requested', 'disputed')
        )
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if has_active_contract {
        return Err(AppError::conflict(
            "Akun tidak dapat dihapus saat masih ada kontrak Escrow aktif atau dalam sengketa.",
        ));
    }

    let has_open_opps_or_pending_intents: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM opportunities
            WHERE employer_id = $1
              AND status IN ('open', 'active', 'awaiting_approval', 'disputed')
        ) OR EXISTS(
            SELECT 1 FROM payment_intents
            WHERE user_id = $1 AND status = 'pending'
        )
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if has_open_opps_or_pending_intents {
        return Err(AppError::conflict(
            "Akun tidak dapat dihapus saat masih ada proyek terbuka atau pembayaran tertunda.",
        ));
    }

    let has_pending_withdrawal: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM wallet_transactions
            WHERE talent_id = $1 AND tx_type = 'withdrawal' AND status = 'pending'
        )
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if has_pending_withdrawal {
        return Err(AppError::conflict(
            "Akun tidak dapat dihapus saat penarikan dana masih dalam proses.",
        ));
    }

    // Guard 2: Forbid if positive wallet balance remains unwithdrawn
    let wallet_balance: i64 = sqlx::query_scalar(
        r#"
        SELECT COALESCE(SUM(
            CASE
                WHEN tx_type = 'escrow_release' THEN amount_minor
                WHEN tx_type = 'withdrawal' AND status <> 'failed' THEN -amount_minor
                ELSE 0
            END
        ), 0)::BIGINT
        FROM wallet_transactions
        WHERE talent_id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if wallet_balance > 0 {
        return Err(AppError::conflict(
            "Tarik seluruh saldo dompet terlebih dahulu sebelum mengajukan penghapusan akun.",
        ));
    }

    // 1. Revoke all active tokens immediately
    revoke_all_user_sessions_tx(&mut tx, &auth.user_id, "uu_pdp_erasure").await?;

    // 2. Snapshot anonymized financial aggregates into 10-year Restricted Retention Vault (Pasal 44 UU PDP & Pasal 75 PP 33/2026)
    let (contracts_count, contracts_gross_sum): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*)::BIGINT, COALESCE(SUM(gross_amount_minor), 0)::BIGINT FROM escrow_contracts WHERE employer_id = $1 OR talent_id = $1",
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    let (payouts_count, payouts_net_sum): (i64, i64) = sqlx::query_as(
        "SELECT COUNT(*)::BIGINT, COALESCE(SUM(net_talent_minor), 0)::BIGINT FROM payout_ledgers WHERE talent_id = $1 OR employer_id = $1",
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let ret_id = format!("ret_{}", Uuid::new_v4().simple());
    sqlx::query(
        r#"
        INSERT INTO financial_retention_vault (id, user_id, retention_until, legal_basis, summary_json)
        VALUES ($1, $2, NOW() + INTERVAL '10 years', 'Pasal 44 UU 27/2022 & Pasal 75 PP 33/2026: retensi wajib pembukuan pajak dan transaksi 10 tahun', $3)
        "#,
    )
    .bind(&ret_id)
    .bind(&auth.user_id)
    .bind(json!({
        "contractsCount": contracts_count,
        "contractsGrossMinor": contracts_gross_sum,
        "payoutsCount": payouts_count,
        "payoutsNetMinor": payouts_net_sum,
    }))
    .execute(&mut *tx)
    .await?;

    let dsar_id = format!("dsar_{}", Uuid::new_v4().simple());
    sqlx::query(
        r#"
        INSERT INTO data_subject_requests (id, user_id, request_type, status, sla_deadline_at, completed_at, legal_basis_note)
        VALUES (
            $1, $2, 'erasure', 'restricted_retention_applied',
            NOW() + INTERVAL '72 hours', NOW(),
            'PII profil dimusnahkan permanen via crypto-shredding DEK (user_pii_vault); ringkasan transaksi keuangan tanpa PII dikunci pada arsip retensi 10 tahun.'
        )
        "#,
    )
    .bind(&dsar_id)
    .bind(&auth.user_id)
    .execute(&mut *tx)
    .await?;

    // 3. Crypto-shred per-user DEK & encrypted PII vault, and anonymize user profile
    sqlx::query("DELETE FROM user_pii_vault WHERE user_id = $1")
        .bind(&auth.user_id)
        .execute(&mut *tx)
        .await?;

    let erased_hash = format!("erased:{}", Uuid::new_v4());
    sqlx::query(
        r#"
        UPDATE users
        SET full_name = 'Pengguna Terhapus',
            email_hash = $1,
            canonical_email_hash = NULL,
            email_enc = $2,
            password_hash = NULL,
            avatar_url = '',
            avatar_s3_key = NULL,
            birth_year = NULL,
            city = 'Redacted',
            lat = 0,
            lng = 0,
            erased_at = NOW(),
            updated_at = NOW()
        WHERE id = $3
        "#,
    )
    .bind(&erased_hash)
    .bind(&[0u8][..])
    .bind(&auth.user_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        UPDATE talent_profiles
        SET education_detail = '',
            experience_summary = '',
            bootcamp_history = '',
            portfolio_url = '',
            linkedin_url = '',
            headline = '',
            first_quest_completed = FALSE
        WHERE user_id = $1
        "#,
    )
    .bind(&auth.user_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE chat_messages SET shared_contact_payload = NULL WHERE sender_id = $1 AND shared_contact_payload IS NOT NULL",
    )
    .bind(&auth.user_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        UPDATE conversation_contact_consents
        SET status = 'revoked',
            employer_consented_at = NULL,
            talent_consented_at = NULL,
            revoked_by_user_id = $1,
            revoked_at = NOW(),
            updated_at = NOW()
        WHERE conversation_id IN (
            SELECT id FROM conversations WHERE employer_id = $1 OR talent_id = $1
        )
        "#,
    )
    .bind(&auth.user_id)
    .execute(&mut *tx)
    .await?;

    // 3. Schedule asynchronous S3 prefix deletion (`kyc/{user_id}/` & `avatars/{user_id}/`)
    schedule_job_tx(&mut tx, "purge_user_s3_objects", &auth.user_id, Utc::now()).await?;

    // 4. Append PII-free erasure audit log (never modifies historical audit rows)
    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("data_subject"),
            entity_type: "user",
            entity_id: &auth.user_id,
            action: "USER_PII_ERASED_UU_PDP",
            before_state: None,
            after_state: json!({ "erased": true }),
        },
    )
    .await?;

    tx.commit().await?;

    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::SET_COOKIE,
        clear_refresh_cookie(state.config.app_env == "production")?,
    );
    Ok((
        resp_headers,
        Json(OkStatusResponse {
            ok: true,
            message: "Data pribadi Anda telah dihapus sesuai hak penghapusan UU PDP.".to_string(),
        }),
    ))
}
