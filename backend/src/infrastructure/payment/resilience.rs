use rand::Rng;
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::RwLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CircuitState {
    Closed,
    Open { opened_at: Instant },
    HalfOpen,
}

#[derive(Clone)]
pub struct MidtransCircuitBreaker {
    state: Arc<RwLock<(CircuitState, u32)>>,
    failure_threshold: u32,
    open_cooldown: Duration,
}

impl MidtransCircuitBreaker {
    pub fn new(failure_threshold: u32, open_cooldown: Duration) -> Self {
        Self {
            state: Arc::new(RwLock::new((CircuitState::Closed, 0))),
            failure_threshold: failure_threshold.max(1),
            open_cooldown,
        }
    }

    pub async fn is_open(&self) -> bool {
        let guard = self.state.read().await;
        matches!(guard.0, CircuitState::Open { opened_at } if opened_at.elapsed() < self.open_cooldown)
    }

    pub async fn allow_request(&self) -> bool {
        let mut guard = self.state.write().await;
        match guard.0 {
            CircuitState::Closed | CircuitState::HalfOpen => true,
            CircuitState::Open { opened_at } => {
                if opened_at.elapsed() >= self.open_cooldown {
                    guard.0 = CircuitState::HalfOpen;
                    true
                } else {
                    false
                }
            }
        }
    }

    pub async fn record_success(&self) {
        let mut guard = self.state.write().await;
        *guard = (CircuitState::Closed, 0);
    }

    pub async fn record_failure(&self) {
        let mut guard = self.state.write().await;
        guard.1 += 1;
        if guard.1 >= self.failure_threshold || matches!(guard.0, CircuitState::HalfOpen) {
            guard.0 = CircuitState::Open {
                opened_at: Instant::now(),
            };
            tracing::error!(
                failures = guard.1,
                "Midtrans circuit breaker tripped to OPEN"
            );
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum RetryableError {
    NotFound404,
    Transient(String),
    Permanent(String),
    CircuitOpen,
}

pub async fn execute_with_full_jitter_backoff<F, Fut, T>(
    breaker: &MidtransCircuitBreaker,
    max_attempts: u32,
    mut op: F,
) -> Result<T, RetryableError>
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = Result<T, RetryableError>>,
{
    if !breaker.allow_request().await {
        return Err(RetryableError::CircuitOpen);
    }
    let base_ms: u64 = 250;
    let cap_ms: u64 = 4_000;

    for attempt in 0..max_attempts.max(1) {
        match op().await {
            Ok(val) => {
                breaker.record_success().await;
                return Ok(val);
            }
            Err(RetryableError::NotFound404) => {
                breaker.record_success().await;
                return Err(RetryableError::NotFound404);
            }
            Err(RetryableError::Permanent(msg)) => return Err(RetryableError::Permanent(msg)),
            Err(RetryableError::Transient(msg)) => {
                if attempt + 1 >= max_attempts.max(1) {
                    breaker.record_failure().await;
                    return Err(RetryableError::Transient(msg));
                }
                let ceiling = cap_ms.min(base_ms.saturating_mul(1u64 << attempt));
                let sleep_ms = rand::thread_rng().gen_range(0..=ceiling);
                tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
            }
            Err(RetryableError::CircuitOpen) => return Err(RetryableError::CircuitOpen),
        }
    }
    Err(RetryableError::Transient("Exhausted retries".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_circuit_breaker_transitions_and_404_does_not_trip() {
        let cb = MidtransCircuitBreaker::new(2, Duration::from_millis(50));

        // 404 from abandoned Snap must not trip breaker
        let res_404: Result<(), RetryableError> =
            execute_with_full_jitter_backoff(&cb, 2, || async { Err(RetryableError::NotFound404) })
                .await;
        assert_eq!(res_404, Err(RetryableError::NotFound404));
        assert!(!cb.is_open().await);

        // Two transient failures trip the circuit breaker
        cb.record_failure().await;
        assert!(!cb.is_open().await);
        cb.record_failure().await;
        assert!(cb.is_open().await);
        assert!(!cb.allow_request().await);

        // Wait cooldown -> transitions to HalfOpen -> success closes it
        tokio::time::sleep(Duration::from_millis(60)).await;
        assert!(cb.allow_request().await);
        cb.record_success().await;
        assert!(!cb.is_open().await);
    }
}
