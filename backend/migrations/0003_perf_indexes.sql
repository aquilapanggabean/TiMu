-- TiMu Release 1.0: Performance Indexes & Partitioned Audit Chain Key
SET lock_timeout = '5s';

-- 1. Escrow contracts (split employer & talent so BitmapOr Index Scan works cleanly)
CREATE INDEX IF NOT EXISTS idx_contracts_employer
    ON escrow_contracts (employer_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_talent
    ON escrow_contracts (talent_id, created_at DESC, id DESC);

-- 2. Conversations (split parties + missing contract_id index)
CREATE INDEX IF NOT EXISTS idx_conversations_employer
    ON conversations (employer_id, last_message_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_talent
    ON conversations (talent_id, last_message_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_contract
    ON conversations (contract_id) WHERE contract_id IS NOT NULL;

-- 3. Applications
CREATE INDEX IF NOT EXISTS idx_applications_employer
    ON applications (employer_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_applications_talent_active
    ON applications (talent_id) WHERE status IN ('applied', 'shortlisted');

-- 4-6. Certificates, Badges, Subscriptions
CREATE INDEX IF NOT EXISTS idx_certs_talent
    ON verifiable_certificates (talent_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_certs_employer
    ON verifiable_certificates (employer_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_skill_badges_talent
    ON skill_badges (talent_id, awarded_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user
    ON subscriptions (user_id, created_at DESC);

-- 7. Wallet transactions (Index-Only Scan balance + Keyset)
CREATE INDEX IF NOT EXISTS idx_wallet_tx_balance
    ON wallet_transactions (talent_id, currency) INCLUDE (tx_type, amount_minor, status);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_keyset
    ON wallet_transactions (talent_id, created_at DESC, id DESC);

-- 8-10. Scheduled jobs, Payment intents, Talent unlocks
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_cancel
    ON scheduled_jobs (job_type, target_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_payment_intents_pending
    ON payment_intents (created_at ASC, id ASC) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_payment_intents_user
    ON payment_intents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_talent_unlocks_active
    ON talent_unlocks (employer_id, talent_id) WHERE refunded_at IS NULL;

-- 11-15. Discovery, Chat Messages, Token Ledger, Opportunities, Audit Chain
CREATE INDEX IF NOT EXISTS idx_talent_profiles_discovery
    ON talent_profiles (candidate_code ASC, user_id ASC)
    WHERE first_quest_completed = TRUE;
CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_desc
    ON chat_messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_token_ledger_starter
    ON token_ledger (employer_id) WHERE reference_id = 'starter_grant';
CREATE INDEX IF NOT EXISTS idx_opportunities_open_keyset
    ON opportunities (is_priority DESC, created_at DESC, id DESC)
    WHERE status = 'open';

-- Add chain_key metadata-only column (PG 11+, does not fire BEFORE UPDATE triggers on existing rows)
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS chain_key TEXT NOT NULL DEFAULT 'global';
CREATE INDEX IF NOT EXISTS idx_audit_logs_chain
    ON audit_logs (chain_key, seq_id DESC) INCLUDE (entry_hash);
