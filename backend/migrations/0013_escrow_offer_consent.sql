-- Status baru untuk alur offer direct hire.
-- Constraint asli dibuat inline tanpa nama, jadi hapus semua CHECK pada escrow_status
-- berdasarkan definisi kolom, bukan nama yang ditebak.
DO $$
DECLARE
    con RECORD;
BEGIN
    FOR con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'escrow_contracts'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%escrow_status%'
    LOOP
        EXECUTE format('ALTER TABLE escrow_contracts DROP CONSTRAINT %I', con.conname);
    END LOOP;
END
$$;

ALTER TABLE escrow_contracts
    ADD CONSTRAINT escrow_contracts_escrow_status_check
    CHECK (escrow_status IN (
        'pending_funding','funded','deliverable_submitted','revision_requested',
        'released','disputed','refunded','awaiting_acceptance','cancelled'
    ));

-- Offer yang dibatalkan tidak boleh menghalangi offer baru untuk talenta yang sama.
DROP INDEX IF EXISTS uq_escrow_contracts_active_project_talent;

CREATE UNIQUE INDEX IF NOT EXISTS uq_escrow_contracts_active_project_talent
    ON escrow_contracts (opportunity_id, talent_id)
    WHERE opportunity_id <> 'direct_hire'
      AND escrow_status NOT IN ('refunded', 'cancelled');