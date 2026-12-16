-- TiMu Release 1.0: Scoped HTTP Idempotency Keys (draft-ietf-httpapi-idempotency-key-header-09 profile)
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS idempotency_keys (
    actor_user_id   TEXT NOT NULL,
    endpoint        TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash    TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('started', 'completed')),
    response_status INT,
    response_body   JSONB,
    lease_until     TIMESTAMPTZ NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (actor_user_id, endpoint, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys (expires_at);
