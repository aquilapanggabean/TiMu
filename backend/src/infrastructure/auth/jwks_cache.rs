use jsonwebtoken::DecodingKey;
use serde::Deserialize;
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::{Mutex, RwLock};

use crate::error::AppError;

const GOOGLE_JWKS_URL: &str = "https://www.googleapis.com/oauth2/v3/certs";
const MIN_CACHE_TTL: Duration = Duration::from_secs(300);
const MAX_CACHE_TTL: Duration = Duration::from_secs(21_600);
const UNKNOWN_KID_COOLDOWN: Duration = Duration::from_secs(60);

#[derive(Debug, Deserialize)]
struct GoogleJwksResponse {
    keys: Vec<GoogleJwk>,
}

#[derive(Debug, Deserialize)]
struct GoogleJwk {
    kid: String,
    n: String,
    e: String,
}

#[derive(Clone)]
struct CachedKey {
    decoding_key: DecodingKey,
}

struct JwksSnapshot {
    keys: HashMap<String, CachedKey>,
    expires_at: Instant,
    last_fetched_at: Option<Instant>,
}

#[derive(Clone)]
pub struct GoogleJwksCache {
    http: reqwest::Client,
    snapshot: Arc<RwLock<JwksSnapshot>>,
    refresh_gate: Arc<Mutex<()>>,
}

impl GoogleJwksCache {
    pub fn new(http: reqwest::Client) -> Self {
        Self {
            http,
            snapshot: Arc::new(RwLock::new(JwksSnapshot {
                keys: HashMap::new(),
                expires_at: Instant::now(),
                last_fetched_at: None,
            })),
            refresh_gate: Arc::new(Mutex::new(())),
        }
    }

    pub async fn get_decoding_key(&self, kid: &str) -> Result<DecodingKey, AppError> {
        let now = Instant::now();
        {
            let guard = self.snapshot.read().await;
            if now < guard.expires_at {
                if let Some(entry) = guard.keys.get(kid) {
                    return Ok(entry.decoding_key.clone());
                }
                if guard
                    .last_fetched_at
                    .map(|t| now.duration_since(t) < UNKNOWN_KID_COOLDOWN)
                    .unwrap_or(false)
                {
                    return Err(AppError::unauthorized(
                        "Kunci RSA Google JWKS tidak ditemukan.",
                    ));
                }
            }
        }

        // Singleflight serializer: only one task refreshes JWKS at a time
        let _gate = self.refresh_gate.lock().await;
        let now = Instant::now();
        {
            let guard = self.snapshot.read().await;
            if now < guard.expires_at {
                if let Some(entry) = guard.keys.get(kid) {
                    return Ok(entry.decoding_key.clone());
                }
                if guard
                    .last_fetched_at
                    .map(|t| now.duration_since(t) < UNKNOWN_KID_COOLDOWN)
                    .unwrap_or(false)
                {
                    return Err(AppError::unauthorized(
                        "Kunci RSA Google JWKS tidak ditemukan.",
                    ));
                }
            }
        }

        self.fetch_and_update().await?;

        let guard = self.snapshot.read().await;
        guard
            .keys
            .get(kid)
            .map(|k| k.decoding_key.clone())
            .ok_or_else(|| AppError::unauthorized("Kunci RSA Google JWKS tidak ditemukan."))
    }

    async fn fetch_and_update(&self) -> Result<(), AppError> {
        let resp = self
            .http
            .get(GOOGLE_JWKS_URL)
            .send()
            .await
            .map_err(|_| AppError::service_unavailable("Gagal mengambil Google JWKS."))?;

        if !resp.status().is_success() {
            return Err(AppError::service_unavailable(
                "Google JWKS merespons non-2xx.",
            ));
        }

        let ttl = parse_effective_ttl(resp.headers());
        let body: GoogleJwksResponse = resp
            .json()
            .await
            .map_err(|_| AppError::unauthorized("Respons Google JWKS tidak valid."))?;

        let mut map = HashMap::with_capacity(body.keys.len());
        for jwk in body.keys {
            if let Ok(dk) = DecodingKey::from_rsa_components(&jwk.n, &jwk.e) {
                map.insert(jwk.kid, CachedKey { decoding_key: dk });
            }
        }

        let fetched_at = Instant::now();
        let mut guard = self.snapshot.write().await;
        guard.keys = map;
        guard.expires_at = fetched_at + ttl;
        guard.last_fetched_at = Some(fetched_at);
        Ok(())
    }
}

pub fn parse_effective_ttl(headers: &reqwest::header::HeaderMap) -> Duration {
    let max_age = headers
        .get(reqwest::header::CACHE_CONTROL)
        .and_then(|v| v.to_str().ok())
        .and_then(|cc| {
            cc.split(',').find_map(|part| {
                let p = part.trim().to_ascii_lowercase();
                p.strip_prefix("max-age=")
                    .and_then(|n| n.parse::<u64>().ok())
            })
        })
        .unwrap_or(3600);

    let age = headers
        .get(reqwest::header::AGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.trim().parse::<u64>().ok())
        .unwrap_or(0);

    Duration::from_secs(max_age.saturating_sub(age)).clamp(MIN_CACHE_TTL, MAX_CACHE_TTL)
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::header::{HeaderMap, HeaderValue, AGE, CACHE_CONTROL};

    #[test]
    fn test_parse_effective_ttl_respects_age_and_clamps() {
        let mut headers = HeaderMap::new();
        headers.insert(
            CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=18000"),
        );
        headers.insert(AGE, HeaderValue::from_static("6000"));
        assert_eq!(parse_effective_ttl(&headers), Duration::from_secs(12_000));

        headers.insert(CACHE_CONTROL, HeaderValue::from_static("max-age=60"));
        headers.insert(AGE, HeaderValue::from_static("0"));
        assert_eq!(parse_effective_ttl(&headers), MIN_CACHE_TTL);
    }
}
