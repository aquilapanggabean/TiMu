use axum::{
    extract::{ConnectInfo, MatchedPath, Request, State},
    http::{header, HeaderMap, HeaderValue},
    middleware::Next,
    response::{IntoResponse, Response},
};
use std::{
    net::{IpAddr, SocketAddr},
    sync::Arc,
};

use crate::error::AppError;
use crate::infrastructure::rate_limit::store::{InMemoryRateLimitStore, RateLimitStore};

#[derive(Clone)]
pub struct IpRateLimiter {
    max_requests: u32,
    window_secs: u64,
    trust_cdn_ip_headers: bool,
    store: Arc<dyn RateLimitStore>,
}

impl IpRateLimiter {
    pub fn new(max_requests: u32, window_secs: u64) -> Self {
        Self::with_store(
            max_requests,
            window_secs,
            Arc::new(InMemoryRateLimitStore::new()),
        )
    }

    pub fn with_store(max_requests: u32, window_secs: u64, store: Arc<dyn RateLimitStore>) -> Self {
        Self {
            max_requests,
            window_secs,
            trust_cdn_ip_headers: false,
            store,
        }
    }

    pub fn with_trust_cdn_headers(mut self, trust: bool) -> Self {
        self.trust_cdn_ip_headers = trust;
        self
    }

    pub async fn check(&self, key: &str) -> Result<u32, u64> {
        let decision = self
            .store
            .check(key, self.max_requests, self.window_secs)
            .await;
        if decision.allowed {
            Ok(decision.remaining)
        } else {
            Err(decision.retry_after_secs)
        }
    }
}

/// Extracts client IP safely against header spoofing:
/// 1. Only trust `cf-connecting-ip` / `true-client-ip` when `trust_cdn_headers` is explicitly enabled.
/// 2. Take the **rightmost** proxy-appended entry in `x-forwarded-for`.
/// 3. Fallback to TCP `ConnectInfo<SocketAddr>`.
pub fn extract_client_ip_from_parts(
    headers: &HeaderMap,
    peer_ip: Option<String>,
    trust_cdn_headers: bool,
) -> String {
    if trust_cdn_headers {
        for hdr in ["cf-connecting-ip", "true-client-ip"] {
            if let Some(ip) = headers
                .get(hdr)
                .and_then(|v| v.to_str().ok())
                .map(str::trim)
                .and_then(|s| s.parse::<IpAddr>().ok())
            {
                return ip.to_string();
            }
        }
    }
    for hdr_val in headers.get_all("x-forwarded-for").iter().rev() {
        if let Ok(raw) = hdr_val.to_str() {
            for candidate in raw.split(',').rev() {
                if let Ok(ip) = candidate.trim().parse::<IpAddr>() {
                    return ip.to_string();
                }
            }
        }
    }
    peer_ip.unwrap_or_else(|| "unknown".to_string())
}

fn extract_client_ip(req: &Request, trust_cdn_headers: bool) -> String {
    let peer = req
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|ConnectInfo(addr)| addr.ip().to_string());
    extract_client_ip_from_parts(req.headers(), peer, trust_cdn_headers)
}

pub async fn rate_limit_middleware(
    State(limiter): State<IpRateLimiter>,
    req: Request,
    next: Next,
) -> Response {
    let ip = extract_client_ip(&req, limiter.trust_cdn_ip_headers);
    let route_template = req
        .extensions()
        .get::<MatchedPath>()
        .map(|p| p.as_str())
        .unwrap_or_else(|| req.uri().path());
    let bucket_key = format!("{}:{}", ip, route_template);
    match limiter.check(&bucket_key).await {
        Ok(_) => next.run(req).await,
        Err(retry_after) => {
            let mut resp = AppError::too_many_requests(
                "Terlalu banyak permintaan. Silakan coba kembali beberapa saat lagi.",
            )
            .into_response();
            if let Ok(val) = HeaderValue::from_str(&retry_after.to_string()) {
                resp.headers_mut().insert(header::RETRY_AFTER, val);
            }
            resp
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_rate_limiter_enforces_limit() {
        let limiter = IpRateLimiter::new(3, 60);
        assert!(limiter.check("127.0.0.1:/api/auth/login").await.is_ok());
        assert!(limiter.check("127.0.0.1:/api/auth/login").await.is_ok());
        assert!(limiter.check("127.0.0.1:/api/auth/login").await.is_ok());
        assert!(limiter.check("127.0.0.1:/api/auth/login").await.is_err());
        assert!(limiter.check("10.0.0.1:/api/auth/login").await.is_ok());
    }

    #[test]
    fn test_xff_anti_spoof_ignores_untrusted_cdn_headers_by_default() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-forwarded-for",
            HeaderValue::from_static("1.2.3.4, 203.0.113.9"),
        );
        headers.insert("cf-connecting-ip", HeaderValue::from_static("198.51.100.7"));
        headers.insert("true-client-ip", HeaderValue::from_static("198.51.100.8"));

        assert_eq!(
            extract_client_ip_from_parts(&headers, Some("10.0.0.5".to_string()), false),
            "203.0.113.9"
        );
        assert_eq!(
            extract_client_ip_from_parts(&headers, Some("10.0.0.5".to_string()), true),
            "198.51.100.7"
        );
    }
}
