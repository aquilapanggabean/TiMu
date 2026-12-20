use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::collections::HashMap;
use std::env;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MidtransFlowMode {
    SyncCompatibleSandbox,
    AsyncSnap,
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub app_env: String,
    pub port: u16,
    pub cors_allowed_origins: Vec<String>,
    pub database_url: String,
    pub database_url_unpooled: String,
    pub pii_encryption_key: [u8; 32],
    pub pii_active_key_version: u16,
    pub pii_keyring: HashMap<u16, [u8; 32]>,
    pub jwt_secret: String,
    pub jwt_access_ttl_secs: i64,
    pub google_client_id: Option<String>,
    pub turnstile_secret_key: Option<String>,
    pub turnstile_site_key: Option<String>,
    pub resend_api_key: Option<String>,
    pub brevo_api_key: Option<String>,
    pub email_from: String,
    pub require_email_otp: bool,
    pub admin_bootstrap_emails: Vec<String>,
    pub allow_demo_session: bool,
    pub seed_demo_data: bool,
    pub seed_catalog_data: bool,
    pub strict_idempotency: bool,
    pub trust_cdn_ip_headers: bool,
    pub argon2_m_cost_kib: u32,
    pub argon2_t_cost: u32,
    pub argon2_p_cost: u32,
    pub argon2_max_concurrent: usize,
    pub starter_employer_tokens: i32,
    pub strict_tier_quotas: bool,
    pub strict_withdraw_min: bool,
    pub scheduler_enabled: bool,
    pub scheduler_interval_secs: u64,
    pub s3_bucket_name: String,
    pub s3_force_path_style: bool,
    pub aws_region: String,
    pub aws_endpoint_url_s3: Option<String>,
    pub aws_access_key_id: Option<String>,
    pub aws_secret_access_key: Option<String>,
    pub audit_worm_s3_bucket: Option<String>,
    pub audit_worm_retention_days: i64,
    pub midtrans_is_production: bool,
    pub midtrans_server_key: Option<String>,
    pub midtrans_signature_secret_key: Option<String>,
    pub midtrans_client_key: Option<String>,
    pub midtrans_flow_mode: MidtransFlowMode,
    pub stripe_secret_key: Option<String>,
    pub xendit_secret_key: Option<String>,
    pub xendit_webhook_token: Option<String>,
    pub xendit_platform_account_id: Option<String>,
    pub direct_payout_mode: bool,
    pub allow_manual_admin_withdrawal: bool,
    pub enable_pmk37_pph22: bool,
    pub is_pkp_ppn_enabled: bool,
}

fn decode_32b_key(b64: &str, name: &str) -> Result<[u8; 32], String> {
    let vec = STANDARD
        .decode(b64.trim())
        .map_err(|e| format!("Invalid {name} base64: {e}"))?;
    if vec.len() != 32 {
        return Err(format!(
            "{name} must decode to exactly 32 bytes, got {}",
            vec.len()
        ));
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&vec);
    Ok(key)
}

impl AppConfig {
    pub fn from_env() -> Result<Self, String> {
        let app_env = env::var("APP_ENV")
            .ok()
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "development".to_string());
        if !matches!(
            app_env.as_str(),
            "development" | "test" | "staging" | "production"
        ) {
            return Err(format!(
                "Invalid APP_ENV '{app_env}'. Allowed values: development, test, staging, production."
            ));
        }

        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let cors_allowed_origins = match env::var("CORS_ALLOWED_ORIGINS") {
            Ok(raw) => raw
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
            Err(_) if app_env == "production" => Vec::new(),
            Err(_) => vec![
                "http://localhost:3000".to_string(),
                "http://localhost:5173".to_string(),
            ],
        };

        let database_url =
            env::var("DATABASE_URL").map_err(|_| "DATABASE_URL is required".to_string())?;
        let database_url_unpooled = env::var("DATABASE_URL_UNPOOLED")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| database_url.clone());

        let pii_b64 = env::var("PII_ENCRYPTION_KEY_B64")
            .map_err(|_| "PII_ENCRYPTION_KEY_B64 is required".to_string())?;
        let pii_encryption_key = decode_32b_key(&pii_b64, "PII_ENCRYPTION_KEY_B64")?;

        let mut pii_keyring = HashMap::new();
        pii_keyring.insert(1, pii_encryption_key);
        if let Some(json_keys) = non_empty_env("PII_ENCRYPTION_KEYS_JSON") {
            let parsed: HashMap<String, String> = serde_json::from_str(&json_keys)
                .map_err(|e| format!("Invalid PII_ENCRYPTION_KEYS_JSON: {e}"))?;
            for (ver_str, key_b64) in parsed {
                let ver: u16 = ver_str.trim().parse().map_err(|_| {
                    format!("Invalid key version '{ver_str}' in PII_ENCRYPTION_KEYS_JSON")
                })?;
                if ver == 0 {
                    return Err("PII key version 0 is invalid".to_string());
                }
                let decoded =
                    decode_32b_key(&key_b64, &format!("PII_ENCRYPTION_KEYS_JSON[{ver}]"))?;
                pii_keyring.insert(ver, decoded);
            }
        }
        let pii_active_key_version = env::var("PII_ACTIVE_KEY_VERSION")
            .ok()
            .and_then(|v| v.trim().parse::<u16>().ok())
            .unwrap_or(1);

        let jwt_secret = env::var("JWT_SECRET")
            .ok()
            .filter(|s| s.trim().len() >= 16)
            .ok_or_else(|| "JWT_SECRET (at least 16 chars) is required".to_string())?;

        let default_jwt_ttl = if app_env == "production" {
            900 // 15 minutes
        } else {
            7 * 86_400
        };
        let jwt_access_ttl_secs = env::var("JWT_ACCESS_TTL_SECS")
            .ok()
            .and_then(|v| v.trim().parse::<i64>().ok())
            .filter(|&v| v >= 60)
            .unwrap_or(default_jwt_ttl);

        // Fail-closed defaults: demo session and demo seed data are disabled in production unless explicitly requested
        let google_client_id = non_empty_env("GOOGLE_CLIENT_ID");
        let turnstile_secret_key = non_empty_env("TURNSTILE_SECRET_KEY");
        let turnstile_site_key = non_empty_env("TURNSTILE_SITE_KEY");
        let resend_api_key = non_empty_env("RESEND_API_KEY");
        let brevo_api_key = non_empty_env("BREVO_API_KEY");
        let email_from = non_empty_env("EMAIL_FROM")
            .unwrap_or_else(|| "TiMu Security <onboarding@resend.dev>".to_string());
        let has_email_provider = resend_api_key.is_some() || brevo_api_key.is_some();
        let require_email_otp = parse_bool_env("REQUIRE_EMAIL_OTP", has_email_provider);
        let admin_bootstrap_emails = env::var("ADMIN_BOOTSTRAP_EMAILS")
            .map(|raw| {
                raw.split(',')
                    .map(|s| s.trim().to_ascii_lowercase())
                    .filter(|s| !s.is_empty() && s.contains('@'))
                    .collect()
            })
            .unwrap_or_default();
        let allow_demo_session = parse_bool_env("ALLOW_DEMO_SESSION", false);
        let seed_demo_data = parse_bool_env("SEED_DEMO_DATA", app_env != "production");
        let seed_catalog_data = parse_bool_env("SEED_CATALOG_DATA", true);
        let strict_idempotency = parse_bool_env("STRICT_IDEMPOTENCY", app_env == "production");
        let trust_cdn_ip_headers = parse_bool_env("TRUST_CDN_IP_HEADERS", false);

        let argon2_m_cost_kib = env::var("ARGON2_M_COST_KIB")
            .ok()
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(19_456)
            .max(19_456);
        let argon2_t_cost = env::var("ARGON2_T_COST")
            .ok()
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(2)
            .max(1);
        let argon2_p_cost = env::var("ARGON2_P_COST")
            .ok()
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(1)
            .max(1);
        let argon2_max_concurrent = env::var("ARGON2_MAX_CONCURRENT")
            .ok()
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(4)
            .clamp(1, 32);

        let starter_employer_tokens = env::var("STARTER_EMPLOYER_TOKENS")
            .ok()
            .and_then(|v| v.parse::<i32>().ok())
            .unwrap_or(crate::domain::first_quest::STARTER_EMPLOYER_TOKENS_DEFAULT)
            .max(0);
        let strict_tier_quotas = parse_bool_env("STRICT_TIER_QUOTAS", false);
        let strict_withdraw_min = parse_bool_env("STRICT_WITHDRAW_MIN", false);
        let scheduler_enabled = parse_bool_env("SCHEDULER_ENABLED", true);
        let scheduler_interval_secs = env::var("SCHEDULER_INTERVAL_SECS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(3600)
            .max(5);

        let s3_bucket_name = env::var("S3_BUCKET_NAME")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| {
                if app_env == "production" {
                    String::new()
                } else {
                    "timu-private".to_string()
                }
            });
        let aws_endpoint_url_s3 = non_empty_env("AWS_ENDPOINT_URL_S3");
        let s3_force_path_style =
            parse_bool_env("S3_FORCE_PATH_STYLE", aws_endpoint_url_s3.is_some());
        let aws_region = env::var("AWS_REGION")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "ap-southeast-1".to_string());

        let audit_worm_s3_bucket = non_empty_env("AUDIT_WORM_S3_BUCKET");
        let audit_worm_retention_days = env::var("AUDIT_WORM_RETENTION_DAYS")
            .ok()
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(3650)
            .max(30);

        let midtrans_is_production = parse_bool_env("MIDTRANS_IS_PRODUCTION", false);
        let midtrans_flow_mode = match non_empty_env("MIDTRANS_FLOW_MODE") {
            None => MidtransFlowMode::SyncCompatibleSandbox,
            Some(raw) => match raw.to_lowercase().as_str() {
                "async_snap" => MidtransFlowMode::AsyncSnap,
                "sync_compatible_sandbox" => MidtransFlowMode::SyncCompatibleSandbox,
                other => {
                    return Err(format!(
                        "Invalid MIDTRANS_FLOW_MODE '{other}'. Allowed values: async_snap, sync_compatible_sandbox."
                    ));
                }
            },
        };

        let cfg = Self {
            app_env,
            port,
            cors_allowed_origins,
            database_url,
            database_url_unpooled,
            pii_encryption_key,
            pii_active_key_version,
            pii_keyring,
            jwt_secret,
            jwt_access_ttl_secs,
            google_client_id,
            turnstile_secret_key,
            turnstile_site_key,
            resend_api_key,
            brevo_api_key,
            email_from,
            require_email_otp,
            admin_bootstrap_emails,
            allow_demo_session,
            seed_demo_data,
            seed_catalog_data,
            strict_idempotency,
            trust_cdn_ip_headers,
            argon2_m_cost_kib,
            argon2_t_cost,
            argon2_p_cost,
            argon2_max_concurrent,
            starter_employer_tokens,
            strict_tier_quotas,
            strict_withdraw_min,
            scheduler_enabled,
            scheduler_interval_secs,
            s3_bucket_name,
            s3_force_path_style,
            aws_region,
            aws_endpoint_url_s3,
            aws_access_key_id: non_empty_env("AWS_ACCESS_KEY_ID"),
            aws_secret_access_key: non_empty_env("AWS_SECRET_ACCESS_KEY"),
            audit_worm_s3_bucket,
            audit_worm_retention_days,
            midtrans_is_production,
            midtrans_server_key: non_empty_env("MIDTRANS_SERVER_KEY"),
            midtrans_signature_secret_key: non_empty_env("MIDTRANS_SIGNATURE_SECRET_KEY"),
            midtrans_client_key: non_empty_env("MIDTRANS_CLIENT_KEY"),
            midtrans_flow_mode,
            stripe_secret_key: non_empty_env("STRIPE_SECRET_KEY"),
            xendit_secret_key: non_empty_env("XENDIT_SECRET_KEY"),
            xendit_webhook_token: non_empty_env("XENDIT_WEBHOOK_TOKEN"),
            xendit_platform_account_id: non_empty_env("XENDIT_PLATFORM_ACCOUNT_ID"),
            direct_payout_mode: parse_bool_env("DIRECT_PAYOUT_MODE", true),
            allow_manual_admin_withdrawal: parse_bool_env("ALLOW_MANUAL_ADMIN_WITHDRAWAL", false),
            enable_pmk37_pph22: parse_bool_env("ENABLE_PMK37_PPH22", false),
            is_pkp_ppn_enabled: parse_bool_env("IS_PKP_PPN_ENABLED", false),
        };

        cfg.validate_security_guards()?;
        Ok(cfg)
    }

    pub fn validate_security_guards(&self) -> Result<(), String> {
        if self.app_env == "production" && self.allow_demo_session {
            return Err(
                "SECURITY VIOLATION: ALLOW_DEMO_SESSION=true is forbidden when APP_ENV=production"
                    .to_string(),
            );
        }

        if self.app_env == "production" && self.seed_demo_data {
            return Err(
                "SECURITY VIOLATION: SEED_DEMO_DATA=true is forbidden when APP_ENV=production"
                    .to_string(),
            );
        }

        if self.app_env == "production" && !self.strict_idempotency {
            return Err(
                "SECURITY VIOLATION: STRICT_IDEMPOTENCY=false is forbidden when APP_ENV=production"
                    .to_string(),
            );
        }

        if !self.pii_keyring.contains_key(&self.pii_active_key_version) {
            return Err(format!(
                "SECURITY VIOLATION: PII_ACTIVE_KEY_VERSION={} is missing from PII keyring",
                self.pii_active_key_version
            ));
        }

        if self.app_env == "production" {
            if self.cors_allowed_origins.is_empty() {
                return Err(
                    "SECURITY VIOLATION: CORS_ALLOWED_ORIGINS must be explicitly set when APP_ENV=production"
                        .to_string(),
                );
            }
            for origin in &self.cors_allowed_origins {
                let lower = origin.to_ascii_lowercase();
                if !lower.starts_with("https://")
                    || lower.contains("localhost")
                    || lower.contains("127.0.0.1")
                {
                    return Err(format!(
                        "SECURITY VIOLATION: CORS origin '{origin}' must be an HTTPS non-localhost origin when APP_ENV=production"
                    ));
                }
            }
            if self.s3_bucket_name.trim().is_empty() || self.s3_bucket_name == "timu-private" {
                return Err(
                    "SECURITY VIOLATION: S3_BUCKET_NAME must be explicitly configured (non-placeholder) when APP_ENV=production"
                        .to_string(),
                );
            }
        }

        if self.midtrans_is_production {
            if self.midtrans_flow_mode != MidtransFlowMode::AsyncSnap {
                return Err(
                    "SECURITY VIOLATION: MIDTRANS_FLOW_MODE must be 'async_snap' when MIDTRANS_IS_PRODUCTION=true"
                        .to_string(),
                );
            }
            let key = self
                .midtrans_server_key
                .as_deref()
                .ok_or_else(|| {
                    "SECURITY VIOLATION: MIDTRANS_SERVER_KEY is required when MIDTRANS_IS_PRODUCTION=true"
                        .to_string()
                })?;
            if key.starts_with("SB-") {
                return Err(
                    "SECURITY VIOLATION: Sandbox MIDTRANS_SERVER_KEY (SB-*) cannot be used when MIDTRANS_IS_PRODUCTION=true"
                        .to_string(),
                );
            }
            if let Some(sig_key) = self.midtrans_signature_secret_key.as_deref() {
                if sig_key.starts_with("SB-") {
                    return Err(
                        "SECURITY VIOLATION: Sandbox MIDTRANS_SIGNATURE_SECRET_KEY (SB-*) cannot be used when MIDTRANS_IS_PRODUCTION=true"
                            .to_string(),
                    );
                }
            }
        }

        Ok(())
    }
}

fn non_empty_env(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn parse_bool_env(name: &str, default: bool) -> bool {
    match env::var(name) {
        Ok(v) => matches!(
            v.trim().to_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        ),
        Err(_) => default,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_cfg() -> AppConfig {
        let mut pii_keyring = HashMap::new();
        pii_keyring.insert(1, [1u8; 32]);
        AppConfig {
            app_env: "development".to_string(),
            port: 8080,
            cors_allowed_origins: vec!["http://localhost:5173".to_string()],
            database_url: "postgres://localhost/timu".to_string(),
            database_url_unpooled: "postgres://localhost/timu".to_string(),
            pii_encryption_key: [1u8; 32],
            pii_active_key_version: 1,
            pii_keyring,
            jwt_secret: "super-secret-jwt-key-for-testing".to_string(),
            jwt_access_ttl_secs: 900,
            google_client_id: None,
            turnstile_secret_key: None,
            turnstile_site_key: None,
            resend_api_key: None,
            brevo_api_key: None,
            email_from: "TiMu Security <onboarding@resend.dev>".to_string(),
            require_email_otp: false,
            admin_bootstrap_emails: Vec::new(),
            allow_demo_session: false,
            seed_demo_data: false,
            seed_catalog_data: false,
            strict_idempotency: true,
            trust_cdn_ip_headers: false,
            argon2_m_cost_kib: 19_456,
            argon2_t_cost: 2,
            argon2_p_cost: 1,
            argon2_max_concurrent: 4,
            starter_employer_tokens: crate::domain::first_quest::STARTER_EMPLOYER_TOKENS_DEFAULT,
            strict_tier_quotas: false,
            strict_withdraw_min: false,
            scheduler_enabled: true,
            scheduler_interval_secs: 60,
            s3_bucket_name: "timu-private".to_string(),
            s3_force_path_style: true,
            aws_region: "ap-southeast-1".to_string(),
            aws_endpoint_url_s3: None,
            aws_access_key_id: None,
            aws_secret_access_key: None,
            audit_worm_s3_bucket: None,
            audit_worm_retention_days: 3650,
            midtrans_is_production: false,
            midtrans_server_key: None,
            midtrans_signature_secret_key: None,
            midtrans_client_key: None,
            midtrans_flow_mode: MidtransFlowMode::SyncCompatibleSandbox,
            stripe_secret_key: None,
            xendit_secret_key: None,
            xendit_webhook_token: None,
            xendit_platform_account_id: None,
            direct_payout_mode: true,
            allow_manual_admin_withdrawal: false,
            enable_pmk37_pph22: false,
            is_pkp_ppn_enabled: false,
        }
    }

    #[test]
    fn test_production_forbids_demo_session() {
        let mut cfg = sample_cfg();
        cfg.app_env = "production".to_string();
        cfg.cors_allowed_origins = vec!["https://timu.live".to_string()];
        cfg.s3_bucket_name = "timu-private-prod".to_string();
        cfg.allow_demo_session = true;
        assert!(cfg.validate_security_guards().is_err());

        cfg.allow_demo_session = false;
        assert!(cfg.validate_security_guards().is_ok());
    }

    #[test]
    fn test_production_requires_strict_idempotency() {
        let mut cfg = sample_cfg();
        cfg.app_env = "production".to_string();
        cfg.cors_allowed_origins = vec!["https://timu.live".to_string()];
        cfg.s3_bucket_name = "timu-private-prod".to_string();
        cfg.strict_idempotency = false;
        assert!(cfg.validate_security_guards().is_err());

        cfg.strict_idempotency = true;
        assert!(cfg.validate_security_guards().is_ok());
    }

    #[test]
    fn test_production_rejects_hardcoded_cors_and_placeholder_bucket() {
        let mut cfg = sample_cfg();
        cfg.app_env = "production".to_string();
        assert!(cfg.validate_security_guards().is_err());

        cfg.cors_allowed_origins = vec!["https://timu.live".to_string()];
        assert!(cfg.validate_security_guards().is_err());

        cfg.s3_bucket_name = "timu-private-prod".to_string();
        assert!(cfg.validate_security_guards().is_ok());
    }

    #[test]
    fn test_midtrans_production_requires_async_snap_and_live_key() {
        let mut cfg = sample_cfg();
        cfg.midtrans_is_production = true;
        cfg.midtrans_flow_mode = MidtransFlowMode::SyncCompatibleSandbox;
        assert!(cfg.validate_security_guards().is_err());

        cfg.midtrans_flow_mode = MidtransFlowMode::AsyncSnap;
        cfg.midtrans_server_key = Some("SB-Mid-server-TEST".to_string());
        assert!(cfg.validate_security_guards().is_err());

        cfg.midtrans_server_key = Some("Mid-server-LIVEKEY".to_string());
        cfg.midtrans_signature_secret_key = Some("SB-Mid-sig-TEST".to_string());
        assert!(cfg.validate_security_guards().is_err());

        cfg.midtrans_signature_secret_key = Some("Mid-sig-LIVEKEY".to_string());
        assert!(cfg.validate_security_guards().is_ok());
    }

    #[test]
    fn test_production_forbids_seed_demo_data() {
        let mut cfg = sample_cfg();
        cfg.app_env = "production".to_string();
        cfg.cors_allowed_origins = vec!["https://timu.live".to_string()];
        cfg.s3_bucket_name = "timu-private-prod".to_string();
        cfg.seed_demo_data = true;
        assert!(cfg.validate_security_guards().is_err());

        cfg.seed_demo_data = false;
        cfg.seed_catalog_data = true;
        assert!(cfg.validate_security_guards().is_ok());
    }
}
