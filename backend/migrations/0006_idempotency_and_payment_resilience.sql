-- TiMu Release 1.0: Strict Idempotency States, Midtrans Partial Refund & Chargeback, & 2-Phase Wallet Reservations
SET lock_timeout = '5s';

ALTER TABLE idempotency_keys
    DROP CONSTRAINT IF EXISTS idempotency_keys_status_check;

ALTER TABLE idempotency_keys
    ADD CONSTRAINT idempotency_keys_status_check
    CHECK (status IN ('started', 'completed', 'completed_unreplayable', 'indeterminate'));

ALTER TABLE payment_intents
    DROP CONSTRAINT IF EXISTS payment_intents_status_check;

ALTER TABLE payment_intents
    ADD COLUMN IF NOT EXISTS refunded_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (refunded_amount_minor >= 0),
    ADD COLUMN IF NOT EXISTS chargeback_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (chargeback_amount_minor >= 0),
    ADD COLUMN IF NOT EXISTS reconcile_attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_reconciled_at TIMESTAMPTZ,
    ADD CONSTRAINT payment_intents_status_check CHECK (
        status IN (
            'pending', 'captured', 'settled', 'failed', 'expired',
            'partially_refunded', 'refunded', 'chargeback_disputed'
        )
    );

CREATE TABLE IF NOT EXISTS payment_refund_events (
    refund_chargeback_id TEXT PRIMARY KEY,
    order_id             TEXT NOT NULL REFERENCES payment_intents(id),
    event_kind           TEXT NOT NULL CHECK (event_kind IN ('refund', 'partial_refund', 'chargeback', 'partial_chargeback')),
    refund_key           TEXT,
    amount_minor         BIGINT NOT NULL CHECK (amount_minor > 0),
    bank_confirmed_at    TIMESTAMPTZ,
    raw_item             JSONB NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_refund_events_order
    ON payment_refund_events (order_id, created_at DESC);

ALTER TABLE wallet_transactions
    DROP CONSTRAINT IF EXISTS wallet_transactions_status_check;

ALTER TABLE wallet_transactions
    ADD CONSTRAINT wallet_transactions_status_check
    CHECK (status IN ('pending', 'available', 'completed', 'failed'));
