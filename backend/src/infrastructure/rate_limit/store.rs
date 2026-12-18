use async_trait::async_trait;
use sqlx::PgPool;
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

const MAX_BUCKETS: usize = 10_000;
const PRUNE_INTERVAL: Duration = Duration::from_secs(5);

struct StoreInner {
    buckets: HashMap<String, (u32, Instant, Duration)>,
    last_pruned: Instant,
}

#[derive(Clone)]
pub struct InMemoryRateLimitStore {
    inner: Arc<Mutex<StoreInner>>,
}

impl Default for InMemoryRateLimitStore {
    fn default() -> Self {
        Self {
            inner: Arc::new(Mutex::new(StoreInner {
                buckets: HashMap::new(),
                last_pruned: Instant::now(),
            })),
        }
    }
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
        let mut guard = self.inner.lock().await;
        if guard.buckets.len() >= MAX_BUCKETS
            && now.duration_since(guard.last_pruned) >= PRUNE_INTERVAL
        {
            guard
                .buckets
                .retain(|_, (_, start, entry_win)| now.duration_since(*start) < *entry_win);
            guard.last_pruned = now;
        }

        if !guard.buckets.contains_key(key) && guard.buckets.len() >= MAX_BUCKETS {
            return RateLimitDecision {
                allowed: false,
                remaining: 0,
                retry_after_secs: window.as_secs().max(1),
            };
        }

        let entry = guard
            .buckets
            .entry(key.to_string())
            .or_insert((0, now, window));
        if now.duration_since(entry.1) >= window {
            *entry = (1, now, window);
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

/// Persistent PostgreSQL-backed rate limit store (survives restarts & multi-instance deploys at Rp0 cost).
#[derive(Clone)]
pub struct PgRateLimitStore {
    db: PgPool,
    fallback: InMemoryRateLimitStore,
}

impl PgRateLimitStore {
    pub fn new(db: PgPool) -> Self {
        Self {
            db,
            fallback: InMemoryRateLimitStore::new(),
        }
    }
}

#[async_trait]
impl RateLimitStore for PgRateLimitStore {
    async fn check(&self, key: &str, max_requests: u32, window_secs: u64) -> RateLimitDecision {
        let win = window_secs.max(1) as i64;
        let row: Result<(i32, i64), sqlx::Error> = sqlx::query_as(
            r#"
            INSERT INTO auth_rate_limits (bucket_key, request_count, window_started_at, window_secs)
            VALUES ($1, 1, NOW(), $2)
            ON CONFLICT (bucket_key) DO UPDATE SET
                request_count = CASE
                    WHEN EXTRACT(EPOCH FROM (NOW() - auth_rate_limits.window_started_at)) >= $2 THEN 1
                    ELSE auth_rate_limits.request_count + 1
                END,
                window_started_at = CASE
                    WHEN EXTRACT(EPOCH FROM (NOW() - auth_rate_limits.window_started_at)) >= $2 THEN NOW()
                    ELSE auth_rate_limits.window_started_at
                END,
                window_secs = $2
            RETURNING request_count, GREATEST(0, EXTRACT(EPOCH FROM (NOW() - window_started_at))::BIGINT)
            "#,
        )
        .bind(key)
        .bind(win)
        .fetch_one(&self.db)
        .await;

        match row {
            Ok((count, elapsed_secs)) => {
                let count_u32 = count.max(0) as u32;
                if count_u32 > max_requests {
                    let retry = (win - elapsed_secs).max(1) as u64;
                    RateLimitDecision {
                        allowed: false,
                        remaining: 0,
                        retry_after_secs: retry,
                    }
                } else {
                    RateLimitDecision {
                        allowed: true,
                        remaining: max_requests.saturating_sub(count_u32),
                        retry_after_secs: 0,
                    }
                }
            }
            Err(err) => {
                tracing::warn!(error = %err, "PgRateLimitStore query failed; falling back to in-memory limiter");
                self.fallback.check(key, max_requests, window_secs).await
            }
        }
    }
}
