-- TiMu Release 1.0: Admin RBAC, Dispute Resolution Accounting, and Certificate Revocation Audit
SET lock_timeout = '5s';

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS platform_role TEXT NOT NULL DEFAULT 'user';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_platform_role'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT chk_users_platform_role
            CHECK (platform_role IN ('user', 'mediator', 'admin'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_platform_role
    ON users (platform_role)
    WHERE platform_role <> 'user';

ALTER TABLE dispute_reports
    ADD COLUMN IF NOT EXISTS resolved_by_user_id TEXT REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS resolution_outcome TEXT,
    ADD COLUMN IF NOT EXISTS resolution_note TEXT,
    ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS talent_payout_minor BIGINT,
    ADD COLUMN IF NOT EXISTS employer_refund_minor BIGINT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_dispute_resolution_outcome'
    ) THEN
        ALTER TABLE dispute_reports
            ADD CONSTRAINT chk_dispute_resolution_outcome
            CHECK (resolution_outcome IS NULL OR resolution_outcome IN ('release_to_talent', 'refund_to_employer', 'split_settlement'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_dispute_reports_status_created
    ON dispute_reports (status, created_at DESC);

ALTER TABLE verifiable_certificates
    ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revocation_reason TEXT;
