-- TiMu Release 1.0: Immutable Audit Chain Verification & WORM S3 Object Lock Checkpoints
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS audit_worm_checkpoints (
    id                 UUID PRIMARY KEY,
    first_seq_id       BIGINT NOT NULL,
    last_seq_id        BIGINT NOT NULL,
    row_count          BIGINT NOT NULL,
    s3_key             TEXT NOT NULL,
    payload_sha256_b64 TEXT NOT NULL,
    status             TEXT NOT NULL CHECK (status IN ('verified', 'tamper_alert')),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_worm_last_seq
    ON audit_worm_checkpoints (last_seq_id DESC);
