-- TiMu Release 1.0: Indonesian Financial, Tax, Labor, Electronic Contract & UU PDP / PP 33/2026 Compliance
SET lock_timeout = '5s';

-- 1. User PII Vault: Per-User DEK Crypto-Shredding, Tax KYC (NIK/NPWP 16), Bank Payout Details & PMK 37/2025 Exemptions
ALTER TABLE user_pii_vault
    ADD COLUMN IF NOT EXISTS user_dek_wrapped BYTEA,
    ADD COLUMN IF NOT EXISTS legal_entity_type TEXT NOT NULL DEFAULT 'individual',
    ADD COLUMN IF NOT EXISTS nik_npwp_16_enc BYTEA,
    ADD COLUMN IF NOT EXISTS nik_npwp_masked TEXT,
    ADD COLUMN IF NOT EXISTS tax_address_enc BYTEA,
    ADD COLUMN IF NOT EXISTS payout_bank_code TEXT,
    ADD COLUMN IF NOT EXISTS payout_account_number_enc BYTEA,
    ADD COLUMN IF NOT EXISTS payout_account_masked TEXT,
    ADD COLUMN IF NOT EXISTS payout_account_holder_name TEXT,
    ADD COLUMN IF NOT EXISTS pmk37_under_500m_declared BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS pmk37_declaration_s3_key TEXT,
    ADD COLUMN IF NOT EXISTS pmk37_skb_s3_key TEXT,
    ADD COLUMN IF NOT EXISTS pmk37_declared_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_pii_legal_entity_type'
    ) THEN
        ALTER TABLE user_pii_vault
            ADD CONSTRAINT chk_user_pii_legal_entity_type
            CHECK (legal_entity_type IN ('individual', 'company_pt', 'company_cv'));
    END IF;
END $$;

-- 2. Escrow Contracts: KUHPerdata 1601b Independent Contractor Framing, PP 71/2019 Clickwrap Evidence, Invoices & Staged 72h Reminders
ALTER TABLE escrow_contracts
    ADD COLUMN IF NOT EXISTS contract_type TEXT NOT NULL DEFAULT 'independent_gig_1601b',
    ADD COLUMN IF NOT EXISTS clickwrap_accepted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS clickwrap_version TEXT,
    ADD COLUMN IF NOT EXISTS clickwrap_ip_prefix TEXT,
    ADD COLUMN IF NOT EXISTS clickwrap_summary_hash TEXT,
    ADD COLUMN IF NOT EXISTS invoice_number TEXT,
    ADD COLUMN IF NOT EXISTS service_fee_receipt_number TEXT,
    ADD COLUMN IF NOT EXISTS review_reminder_24h_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS review_reminder_60h_sent_at TIMESTAMPTZ;

-- 3. Direct Payout Ledgers (PBI 10/2025 Direct Settlement Replacement for Stored Wallet Balances)
CREATE TABLE IF NOT EXISTS payout_ledgers (
    id                   TEXT PRIMARY KEY,
    contract_id          TEXT NOT NULL REFERENCES escrow_contracts(id),
    talent_id            TEXT NOT NULL REFERENCES users(id),
    employer_id          TEXT NOT NULL REFERENCES users(id),
    provider             TEXT NOT NULL,
    provider_payout_id   TEXT,
    provider_split_id    TEXT,
    gross_amount_minor   BIGINT NOT NULL CHECK (gross_amount_minor > 0),
    platform_fee_minor   BIGINT NOT NULL CHECK (platform_fee_minor >= 0),
    pph22_withheld_minor BIGINT NOT NULL DEFAULT 0 CHECK (pph22_withheld_minor >= 0),
    ppn_on_fee_minor     BIGINT NOT NULL DEFAULT 0 CHECK (ppn_on_fee_minor >= 0),
    net_talent_minor     BIGINT NOT NULL CHECK (net_talent_minor >= 0),
    currency             TEXT NOT NULL,
    destination_masked   TEXT,
    status               TEXT NOT NULL CHECK (status IN ('queued', 'disbursed', 'failed', 'requires_bank_details')),
    failure_reason       TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    disbursed_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payout_ledgers_talent
    ON payout_ledgers (talent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_ledgers_contract
    ON payout_ledgers (contract_id);

-- 4. UU PDP / PP 33/2026 Data Subject Requests (3x24h SLA Tracking)
CREATE TABLE IF NOT EXISTS data_subject_requests (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id),
    request_type    TEXT NOT NULL CHECK (request_type IN ('access_export', 'erasure')),
    status          TEXT NOT NULL CHECK (status IN ('received', 'completed', 'restricted_retention_applied')),
    requested_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sla_deadline_at TIMESTAMPTZ NOT NULL,
    completed_at    TIMESTAMPTZ,
    legal_basis_note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_dsar_user_requested
    ON data_subject_requests (user_id, requested_at DESC);

-- 5. Anonymized 10-Year Financial Retention Vault (Pasal 44 UU PDP & Pasal 75 PP 33/2026)
CREATE TABLE IF NOT EXISTS financial_retention_vault (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    retention_until TIMESTAMPTZ NOT NULL,
    legal_basis     TEXT NOT NULL,
    summary_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financial_retention_user
    ON financial_retention_vault (user_id);
