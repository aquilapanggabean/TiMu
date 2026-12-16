-- TiMu Release 1.0 PostgreSQL Schema (15 Core Entities + Append-Only Audit Trigger)

-- 1. Pengguna Inti & Dual-Mode Flags
CREATE TABLE IF NOT EXISTS users (
    id                  TEXT PRIMARY KEY,
    email_hash          TEXT UNIQUE NOT NULL,
    email_enc           BYTEA NOT NULL,
    password_hash       TEXT,
    auth_provider       TEXT NOT NULL DEFAULT 'local',
    email_verified      BOOLEAN NOT NULL DEFAULT FALSE,
    full_name           TEXT NOT NULL,
    avatar_s3_key       TEXT,
    avatar_url          TEXT NOT NULL DEFAULT '',
    active_mode         TEXT NOT NULL CHECK (active_mode IN ('talent', 'employer')),
    has_talent_profile  BOOLEAN NOT NULL DEFAULT FALSE,
    has_employer_profile BOOLEAN NOT NULL DEFAULT FALSE,
    easy_mode           BOOLEAN NOT NULL DEFAULT FALSE,
    birth_year          INT,
    country_code        TEXT NOT NULL DEFAULT 'ID',
    city                TEXT NOT NULL DEFAULT 'Bandung',
    lat                 DOUBLE PRECISION NOT NULL DEFAULT -6.9175,
    lng                 DOUBLE PRECISION NOT NULL DEFAULT 107.6191,
    timezone            TEXT NOT NULL DEFAULT 'UTC+7',
    preferred_currency  TEXT NOT NULL DEFAULT 'IDR' CHECK (preferred_currency IN ('USD','IDR','EUR','GBP','SGD')),
    preferred_locale    TEXT NOT NULL DEFAULT 'id' CHECK (preferred_locale IN ('en','id')),
    theme_preference    TEXT NOT NULL DEFAULT 'light' CHECK (theme_preference IN ('light','dark')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PII Terenkripsi AES-256-GCM (Terpisah dari Profil Publik)
CREATE TABLE IF NOT EXISTS user_pii_vault (
    user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    phone_private_enc   BYTEA,
    ktp_number_enc      BYTEA,
    ktp_s3_key          TEXT,
    key_version         INT NOT NULL DEFAULT 1,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Profil Talenta Publik (Bebas PII untuk Blind Discovery)
CREATE TABLE IF NOT EXISTS talent_profiles (
    user_id                        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    candidate_code                 TEXT UNIQUE NOT NULL,
    category                       TEXT NOT NULL,
    education_detail               TEXT NOT NULL DEFAULT '',
    experience_summary             TEXT NOT NULL DEFAULT '',
    has_no_formal_experience       BOOLEAN NOT NULL DEFAULT FALSE,
    career_field                   TEXT NOT NULL,
    interests                      JSONB NOT NULL DEFAULT '[]'::jsonb,
    top_skills                     JSONB NOT NULL DEFAULT '[]'::jsonb,
    work_modes                     JSONB NOT NULL DEFAULT '["remote"]'::jsonb,
    bootcamp_history               TEXT NOT NULL DEFAULT '',
    portfolio_url                  TEXT NOT NULL DEFAULT '',
    linkedin_url                   TEXT NOT NULL DEFAULT '',
    headline                       TEXT NOT NULL DEFAULT '',
    exp_points                     INT NOT NULL DEFAULT 0 CHECK (exp_points >= 0),
    tier_level                     INT NOT NULL DEFAULT 0 CHECK (tier_level BETWEEN 0 AND 4),
    first_quest_completed          BOOLEAN NOT NULL DEFAULT FALSE,
    profile_completion_exp_awarded BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified                    BOOLEAN NOT NULL DEFAULT FALSE,
    is_premium                     BOOLEAN NOT NULL DEFAULT FALSE,
    completed_gigs_count           INT NOT NULL DEFAULT 0 CHECK (completed_gigs_count >= 0),
    avatar_palette                 TEXT NOT NULL DEFAULT '#4F46E5',
    last_active_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Profil UMKM & Saldo Token
CREATE TABLE IF NOT EXISTS employer_profiles (
    user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    business_name       TEXT NOT NULL,
    industry            TEXT NOT NULL,
    city                TEXT NOT NULL,
    country_code        TEXT NOT NULL DEFAULT 'ID',
    timezone            TEXT NOT NULL DEFAULT 'UTC+7',
    token_balance       INT NOT NULL DEFAULT 3 CHECK (token_balance >= 0),
    is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
    is_premium          BOOLEAN NOT NULL DEFAULT FALSE,
    premium_expires_at  TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Catatan Unlock Kontak (1 Token) + Status Balasan 2x24 Jam
CREATE TABLE IF NOT EXISTS talent_unlocks (
    id                  TEXT PRIMARY KEY,
    employer_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    talent_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tokens_spent        INT NOT NULL DEFAULT 1,
    talent_replied      BOOLEAN NOT NULL DEFAULT FALSE,
    refunded_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (employer_id, talent_id)
);

-- 6. Ledger Mutasi Token (Immutable Ledger)
CREATE TABLE IF NOT EXISTS token_ledger (
    id                  TEXT PRIMARY KEY,
    employer_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delta               INT NOT NULL,
    reason              TEXT NOT NULL,
    reference_id        TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_token_ledger_employer ON token_ledger (employer_id, created_at DESC);

-- 7. Proyek / Lowongan UMKM
CREATE TABLE IF NOT EXISTS opportunities (
    id                  TEXT PRIMARY KEY,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    opportunity_type    TEXT NOT NULL CHECK (opportunity_type IN ('escrow_gig','part_time','full_time')),
    title               TEXT NOT NULL,
    description         TEXT NOT NULL,
    deliverable_scope   TEXT NOT NULL,
    career_field        TEXT NOT NULL,
    work_mode           TEXT NOT NULL CHECK (work_mode IN ('remote','onsite','hybrid')),
    city                TEXT NOT NULL,
    lat                 DOUBLE PRECISION NOT NULL,
    lng                 DOUBLE PRECISION NOT NULL,
    timezone            TEXT NOT NULL,
    budget_minor        BIGINT NOT NULL CHECK (budget_minor > 0),
    currency            TEXT NOT NULL CHECK (currency IN ('USD','IDR','EUR','GBP','SGD')),
    deadline            TEXT NOT NULL,
    quota_total         INT NOT NULL DEFAULT 1 CHECK (quota_total BETWEEN 1 AND 20),
    quota_filled        INT NOT NULL DEFAULT 0 CHECK (quota_filled >= 0 AND quota_filled <= quota_total),
    is_priority         BOOLEAN NOT NULL DEFAULT FALSE,
    status              TEXT NOT NULL CHECK (status IN ('pending_payment','open','active','awaiting_approval','completed','disputed','closed')),
    publish_token_cost  INT NOT NULL DEFAULT 5,
    escrow_funded_minor BIGINT,
    escrow_payment_ref  TEXT,
    escrow_paid_at      TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_opportunities_employer ON opportunities (employer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_opportunities_status ON opportunities (status, created_at DESC);

-- 8. Lamaran (Anti-Duplikat Deterministik)
CREATE TABLE IF NOT EXISTS applications (
    id                  TEXT PRIMARY KEY,
    opportunity_id      TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    talent_id           TEXT NOT NULL REFERENCES users(id),
    pitch               TEXT NOT NULL,
    portfolio_link      TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL CHECK (status IN ('applied','shortlisted','hired','closed')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (opportunity_id, talent_id)
);
CREATE INDEX IF NOT EXISTS idx_applications_opp ON applications (opportunity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_applications_talent ON applications (talent_id, created_at DESC);

-- 9. Kontrak Escrow (Pre-Funded Lock, 90/10 Split, 72h Review Window, Max 2x Revision)
CREATE TABLE IF NOT EXISTS escrow_contracts (
    id                          TEXT PRIMARY KEY,
    opportunity_id              TEXT NOT NULL,
    employer_id                 TEXT NOT NULL REFERENCES users(id),
    talent_id                   TEXT NOT NULL REFERENCES users(id),
    title                       TEXT NOT NULL,
    scope_summary               TEXT NOT NULL,
    gross_amount_minor          BIGINT NOT NULL CHECK (gross_amount_minor > 0),
    platform_fee_minor          BIGINT NOT NULL CHECK (platform_fee_minor >= 0),
    net_talent_minor            BIGINT NOT NULL CHECK (net_talent_minor > 0),
    currency                    TEXT NOT NULL CHECK (currency IN ('USD','IDR','EUR','GBP','SGD')),
    escrow_provider             TEXT NOT NULL CHECK (escrow_provider IN ('sandbox_simulator','stripe_connect_express','regional_psp')),
    escrow_status               TEXT NOT NULL CHECK (escrow_status IN ('pending_funding','funded','deliverable_submitted','revision_requested','released','disputed','refunded')),
    provider_payment_intent_id  TEXT NOT NULL,
    deliverable_url             TEXT NOT NULL DEFAULT '',
    deliverable_s3_key          TEXT,
    deliverable_note            TEXT NOT NULL DEFAULT '',
    deliverable_submitted_at    TIMESTAMPTZ,
    review_deadline_at          TIMESTAMPTZ,
    revision_count              INT NOT NULL DEFAULT 0 CHECK (revision_count BETWEEN 0 AND 2),
    revision_notes              JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (platform_fee_minor + net_talent_minor = gross_amount_minor)
);
CREATE INDEX IF NOT EXISTS idx_contracts_parties ON escrow_contracts (employer_id, talent_id, created_at DESC);

-- 10. Laporan Sengketa Dua Arah
CREATE TABLE IF NOT EXISTS dispute_reports (
    id                       TEXT PRIMARY KEY,
    contract_id              TEXT UNIQUE NOT NULL REFERENCES escrow_contracts(id) ON DELETE CASCADE,
    opportunity_id           TEXT,
    reported_by_user_id      TEXT NOT NULL REFERENCES users(id),
    reported_by_role         TEXT NOT NULL CHECK (reported_by_role IN ('employer','talent')),
    reason                   TEXT NOT NULL,
    chronology               TEXT NOT NULL,
    evidence_file_name       TEXT,
    evidence_s3_key          TEXT,
    evidence_url             TEXT,
    chat_transcript_attached BOOLEAN NOT NULL DEFAULT TRUE,
    conversation_id          TEXT,
    status                   TEXT NOT NULL CHECK (status IN ('under_review','resolved')),
    resolution_note          TEXT,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at              TIMESTAMPTZ
);

-- 11. Ruang Chat & Pesan
CREATE TABLE IF NOT EXISTS conversations (
    id                   TEXT PRIMARY KEY,
    employer_id          TEXT NOT NULL REFERENCES users(id),
    talent_id            TEXT NOT NULL REFERENCES users(id),
    contract_id          TEXT REFERENCES escrow_contracts(id),
    last_message_preview TEXT NOT NULL DEFAULT '',
    last_message_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conversations_parties ON conversations (employer_id, talent_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
    id                      TEXT PRIMARY KEY,
    conversation_id         TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id               TEXT NOT NULL,
    sender_name             TEXT NOT NULL,
    body                    TEXT NOT NULL,
    attachment_url          TEXT,
    attachment_s3_key       TEXT,
    shared_contact_payload  JSONB,
    read_at                 TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_conv ON chat_messages (conversation_id, created_at ASC);

-- 12. Dompet Talenta, Sertifikat, Badge, Review, & Langganan
CREATE TABLE IF NOT EXISTS wallet_transactions (
    id                  TEXT PRIMARY KEY,
    talent_id           TEXT NOT NULL REFERENCES users(id),
    contract_id         TEXT REFERENCES escrow_contracts(id),
    tx_type             TEXT NOT NULL CHECK (tx_type IN ('escrow_release','platform_fee','withdrawal')),
    description         TEXT NOT NULL,
    amount_minor        BIGINT NOT NULL CHECK (amount_minor > 0),
    currency            TEXT NOT NULL CHECK (currency IN ('USD','IDR','EUR','GBP','SGD')),
    status              TEXT NOT NULL CHECK (status IN ('pending','available','completed')),
    payout_destination  TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_talent ON wallet_transactions (talent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS verifiable_certificates (
    id                  TEXT PRIMARY KEY,
    verification_code   TEXT UNIQUE NOT NULL,
    contract_id         TEXT UNIQUE NOT NULL,
    talent_id           TEXT NOT NULL REFERENCES users(id),
    talent_name         TEXT NOT NULL,
    employer_id         TEXT NOT NULL REFERENCES users(id),
    business_name       TEXT NOT NULL,
    project_title       TEXT NOT NULL,
    skills_validated    JSONB NOT NULL DEFAULT '[]'::jsonb,
    audit_hash          TEXT NOT NULL,
    issued_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS skill_badges (
    id                      TEXT PRIMARY KEY,
    talent_id               TEXT NOT NULL REFERENCES users(id),
    badge_name              TEXT NOT NULL,
    career_field            TEXT NOT NULL,
    earned_from_contract_id TEXT NOT NULL REFERENCES escrow_contracts(id),
    awarded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
    id                  TEXT PRIMARY KEY,
    contract_id         TEXT NOT NULL REFERENCES escrow_contracts(id),
    reviewer_id         TEXT NOT NULL REFERENCES users(id),
    reviewee_id         TEXT NOT NULL REFERENCES users(id),
    rating              INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment             TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (contract_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id                       TEXT PRIMARY KEY,
    user_id                  TEXT NOT NULL REFERENCES users(id),
    plan_type                TEXT NOT NULL CHECK (plan_type IN ('talent_premium','employer_premium','verification_badge')),
    status                   TEXT NOT NULL CHECK (status IN ('active','cancelled')),
    amount_minor             BIGINT NOT NULL,
    currency                 TEXT NOT NULL,
    current_period_end       TIMESTAMPTZ NOT NULL,
    provider_subscription_id TEXT NOT NULL,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Payment Intents & Midtrans Webhook Idempotency
CREATE TABLE IF NOT EXISTS payment_intents (
    id                      TEXT PRIMARY KEY,
    user_id                 TEXT NOT NULL REFERENCES users(id),
    purpose                 TEXT NOT NULL CHECK (purpose IN ('escrow_opportunity','escrow_contract','token_pack','subscription','withdrawal')),
    reference_id            TEXT NOT NULL,
    provider                TEXT NOT NULL,
    amount_minor            BIGINT NOT NULL CHECK (amount_minor > 0),
    currency                TEXT NOT NULL,
    status                  TEXT NOT NULL CHECK (status IN ('pending','captured','settled','failed','expired','refunded')),
    snap_token              TEXT,
    redirect_url            TEXT,
    payment_type            TEXT,
    va_numbers              JSONB,
    provider_transaction_id TEXT,
    raw_metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
    expires_at              TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
    id                  TEXT PRIMARY KEY,
    provider            TEXT NOT NULL,
    order_id            TEXT NOT NULL,
    transaction_status  TEXT NOT NULL,
    signature_verified  BOOLEAN NOT NULL,
    idempotency_key     TEXT UNIQUE NOT NULL,
    payload             JSONB NOT NULL,
    processed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Background Scheduler Queue
CREATE TABLE IF NOT EXISTS scheduled_jobs (
    id                  UUID PRIMARY KEY,
    job_type            TEXT NOT NULL,
    target_id           TEXT NOT NULL,
    run_at              TIMESTAMPTZ NOT NULL,
    status              TEXT NOT NULL CHECK (status IN ('pending','processing','completed','cancelled','failed')),
    attempts            INT NOT NULL DEFAULT 0,
    last_error          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due ON scheduled_jobs (status, run_at) WHERE status = 'pending';

-- 15. Append-Only Immutable Audit Log (WIB / UTC+7)
CREATE TABLE IF NOT EXISTS audit_logs (
    seq_id              BIGSERIAL PRIMARY KEY,
    event_id            UUID UNIQUE NOT NULL,
    actor_user_id       TEXT,
    actor_role          TEXT,
    entity_type         TEXT NOT NULL,
    entity_id           TEXT NOT NULL,
    action              TEXT NOT NULL,
    before_state        JSONB,
    after_state         JSONB NOT NULL,
    prev_hash           TEXT NOT NULL,
    entry_hash          TEXT NOT NULL,
    occurred_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    occurred_at_wib     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id, seq_id DESC);

-- Proteksi Database: Larang UPDATE dan DELETE pada tabel audit_logs
CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only and immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();
