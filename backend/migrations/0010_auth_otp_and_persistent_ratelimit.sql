-- Anti-alias canonical email uniqueness, 6-digit Email OTP verification, and persistent PostgreSQL auth rate limiting.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS canonical_email_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_canonical_email_hash_active
    ON users (canonical_email_hash)
    WHERE canonical_email_hash IS NOT NULL AND erased_at IS NULL;

CREATE TABLE IF NOT EXISTS email_verification_otps (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    otp_hash TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_otps_user_active
    ON email_verification_otps (user_id, created_at DESC)
    WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
    bucket_key TEXT PRIMARY KEY,
    request_count INT NOT NULL DEFAULT 1,
    window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    window_secs BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_window
    ON auth_rate_limits (window_started_at);
