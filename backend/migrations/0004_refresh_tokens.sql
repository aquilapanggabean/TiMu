-- TiMu Release 1.0: Short-Lived JWT Version, Rotating Refresh Tokens, & UU PDP Erasure Metadata
SET lock_timeout = '5s';

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS pii_key_version SMALLINT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS erased_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id                  UUID PRIMARY KEY,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    family_id           UUID NOT NULL,
    token_hash          TEXT UNIQUE NOT NULL,
    replaced_by_id      UUID REFERENCES refresh_tokens(id),
    expires_at          TIMESTAMPTZ NOT NULL,
    absolute_expires_at TIMESTAMPTZ NOT NULL,
    rotated_at          TIMESTAMPTZ,
    revoked_at          TIMESTAMPTZ,
    revoked_reason      TEXT,
    user_agent_hash     TEXT,
    ip_prefix           TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family
    ON refresh_tokens (family_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active
    ON refresh_tokens (user_id, created_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires
    ON refresh_tokens (expires_at);
