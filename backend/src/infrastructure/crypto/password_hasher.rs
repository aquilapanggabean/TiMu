use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Algorithm, Argon2, Params, Version,
};
use rand::rngs::OsRng;
use std::{sync::Arc, time::Duration};
use tokio::sync::Semaphore;

use crate::error::AppError;

pub const MAX_PASSWORD_BYTES: usize = 1024;
const DUMMY_PHC_HASH: &str =
    "$argon2id$v=19$m=19456,t=2,p=1$c2FsdHlzYWx0eXNhbHQxNg$5p7jP8X8m6t6w3v2n1b0v9c8x7z6a5s4d3f2g1h0j9k";

#[derive(Clone)]
pub struct PasswordService {
    params: Params,
    max_concurrent: usize,
    semaphore: Arc<Semaphore>,
    acquire_timeout: Duration,
}

impl PasswordService {
    /// Render 512MB safe defaults: `(19456, 2, 1, max_concurrent = 4)` (~76 MiB peak for 4 workers).
    pub fn new(
        m_cost_kib: u32,
        t_cost: u32,
        p_cost: u32,
        max_concurrent: usize,
    ) -> Result<Self, String> {
        let params = Params::new(m_cost_kib, t_cost, p_cost, Some(32))
            .map_err(|e| format!("Invalid Argon2id params: {e}"))?;
        let capped = max_concurrent.max(1);
        Ok(Self {
            params,
            max_concurrent: capped,
            semaphore: Arc::new(Semaphore::new(capped)),
            acquire_timeout: Duration::from_secs(3),
        })
    }

    pub fn inflight_permits(&self) -> usize {
        self.max_concurrent
            .saturating_sub(self.semaphore.available_permits())
    }

    pub async fn hash_password(&self, password: String) -> Result<String, AppError> {
        if password.len() > MAX_PASSWORD_BYTES {
            return Err(AppError::bad_request(
                "Kata sandi melebihi batas panjang maksimum.",
            ));
        }
        let permit =
            tokio::time::timeout(self.acquire_timeout, self.semaphore.clone().acquire_owned())
                .await
                .map_err(|_| {
                    AppError::service_unavailable(
                        "Server autentikasi sedang sibuk, coba sesaat lagi.",
                    )
                })?
                .map_err(|_| AppError::internal("Password semaphore closed"))?;

        let params = self.params.clone();
        tokio::task::spawn_blocking(move || {
            let _permit = permit;
            let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
            let salt = SaltString::generate(&mut OsRng);
            argon2
                .hash_password(password.as_bytes(), &salt)
                .map(|h| h.to_string())
                .map_err(|e| AppError::internal(format!("Argon2id hash error: {e}")))
        })
        .await
        .map_err(|e| AppError::internal(format!("Blocking join error: {e}")))?
    }

    /// Verifies `password` in `spawn_blocking` bounded by semaphore.
    /// Executes dummy verification when `stored_phc` is `None` to prevent timing enumeration.
    /// Returns `Ok((verified, needs_rehash))`.
    pub async fn verify_password(
        &self,
        password: String,
        stored_phc: Option<String>,
    ) -> Result<(bool, bool), AppError> {
        if password.len() > MAX_PASSWORD_BYTES {
            return Ok((false, false));
        }
        let permit =
            tokio::time::timeout(self.acquire_timeout, self.semaphore.clone().acquire_owned())
                .await
                .map_err(|_| {
                    AppError::service_unavailable(
                        "Server autentikasi sedang sibuk, coba sesaat lagi.",
                    )
                })?
                .map_err(|_| AppError::internal("Password semaphore closed"))?;

        let target_params = self.params.clone();
        tokio::task::spawn_blocking(move || {
            let _permit = permit;
            let is_dummy = stored_phc.is_none();
            let phc_str = stored_phc.as_deref().unwrap_or(DUMMY_PHC_HASH);
            let parsed = PasswordHash::new(phc_str)
                .map_err(|_| AppError::internal("Corrupted stored password hash"))?;

            let verifier = Argon2::default();
            let valid = !is_dummy
                && verifier
                    .verify_password(password.as_bytes(), &parsed)
                    .is_ok();
            let needs_rehash = if valid {
                let stored_m = parsed
                    .params
                    .get("m")
                    .and_then(|v| v.decimal().ok())
                    .unwrap_or(0);
                let stored_t = parsed
                    .params
                    .get("t")
                    .and_then(|v| v.decimal().ok())
                    .unwrap_or(0);
                stored_m < target_params.m_cost() || stored_t < target_params.t_cost()
            } else {
                false
            };
            Ok((valid, needs_rehash))
        })
        .await
        .map_err(|e| AppError::internal(format!("Blocking join error: {e}")))?
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_password_service_hash_verify_and_dummy() {
        let svc = PasswordService::new(19_456, 2, 1, 2).unwrap();
        let hash = svc
            .hash_password("timu-secret-2026".to_string())
            .await
            .unwrap();

        let (ok, rehash) = svc
            .verify_password("timu-secret-2026".to_string(), Some(hash.clone()))
            .await
            .unwrap();
        assert!(ok);
        assert!(!rehash);

        let (bad, _) = svc
            .verify_password("wrong-password".to_string(), Some(hash))
            .await
            .unwrap();
        assert!(!bad);

        let (dummy_ok, _) = svc
            .verify_password("anything".to_string(), None)
            .await
            .unwrap();
        assert!(!dummy_ok);

        let too_long = "a".repeat(MAX_PASSWORD_BYTES + 1);
        assert!(svc.hash_password(too_long).await.is_err());
    }
}
