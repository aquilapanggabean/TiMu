use async_trait::async_trait;
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

#[derive(Debug, Clone, Copy)]
pub struct RateLimitDecision {
    pub allowed: bool,
    pub remaining: u32,
    pub retry_after_secs: u64,
}

#[async_trait]
pub trait RateLimitStore: Send + Sync {
    async fn check(&self, key: &str, max_requests: u32, window_secs: u64) -> RateLimitDecision;
}

/// Atomic Sliding Window Counter Lua Script for Redis / Valkey Cluster (1 RTT, hash-tag `{key}`).
pub const REDIS_SLIDING_WINDOW_LUA: &str = r#"
local curr_key = KEYS[1]
local prev_key = KEYS[2]
local max_req  = tonumber(ARGV[1])
local win_secs = tonumber(ARGV[2])
local elapsed  = tonumber(ARGV[3])

local prev_count = tonumber(redis.call('GET', prev_key) or '0')
local curr_count = tonumber(redis.call('GET', curr_key) or '0')
local weight     = (win_secs - elapsed) / win_secs
local estimated  = curr_count + (prev_count * weight)

if estimated >= max_req then
    local retry = math.max(1, math.ceil(win_secs - elapsed))
    return {0, 0, retry}
end

local new_curr = redis.call('INCR', curr_key)
if new_curr == 1 then
    redis.call('EXPIRE', curr_key, win_secs * 2)
end
local rem = math.max(0, math.floor(max_req - (new_curr + prev_count * weight)))
return {1, rem, 0}
"#;

#[derive(Clone, Default)]
pub struct InMemoryRateLimitStore {
    buckets: Arc<Mutex<HashMap<String, (u32, Instant)>>>,
}

impl InMemoryRateLimitStore {
    pub fn new() -> Self {
        Self::default()
    }
}

#[async_trait]
impl RateLimitStore for InMemoryRateLimitStore {
    async fn check(&self, key: &str, max_requests: u32, window_secs: u64) -> RateLimitDecision {
        let now = Instant::now();
        let window = Duration::from_secs(window_secs.max(1));
        let mut guard = self.buckets.lock().await;
        if guard.len() > 5_000 {
            guard.retain(|_, (_, start)| now.duration_since(*start) < window);
        }

        let entry = guard.entry(key.to_string()).or_insert((0, now));
        if now.duration_since(entry.1) >= window {
            *entry = (1, now);
            return RateLimitDecision {
                allowed: true,
                remaining: max_requests.saturating_sub(1),
                retry_after_secs: 0,
            };
        }

        if entry.0 >= max_requests {
            let elapsed = now.duration_since(entry.1);
            let retry_after = window.saturating_sub(elapsed).as_secs().max(1);
            return RateLimitDecision {
                allowed: false,
                remaining: 0,
                retry_after_secs: retry_after,
            };
        }

        entry.0 += 1;
        RateLimitDecision {
            allowed: true,
            remaining: max_requests.saturating_sub(entry.0),
            retry_after_secs: 0,
        }
    }
}
