-- TiMu Release 1.0: Mutual Opt-In Contact Sharing Consent (Modul D PRD_TIMU_v2 & UU PDP)
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS conversation_contact_consents (
    conversation_id       TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    channel               TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'phone')),
    employer_consented_at TIMESTAMPTZ,
    talent_consented_at   TIMESTAMPTZ,
    revoked_by_user_id    TEXT,
    revoked_at            TIMESTAMPTZ,
    status                TEXT NOT NULL CHECK (status IN ('pending_counterparty', 'mutual_active', 'revoked')),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
