-- Satu pelamar hanya boleh memiliki satu kontrak Escrow aktif per proyek.
-- 'direct_hire' dikecualikan karena tidak terikat proyek dan boleh berulang.
DO $$
DECLARE
    duplicate_pairs INTEGER;
BEGIN
    SELECT COUNT(*) INTO duplicate_pairs
    FROM (
        SELECT 1
        FROM escrow_contracts
        WHERE opportunity_id <> 'direct_hire'
          AND escrow_status <> 'refunded'
        GROUP BY opportunity_id, talent_id
        HAVING COUNT(*) > 1
    ) duplicates;

    IF duplicate_pairs > 0 THEN
        RAISE EXCEPTION
            'Ditemukan % pasangan kontrak Escrow aktif duplikat. Rapikan data escrow_contracts sebelum migrasi ini dijalankan.',
            duplicate_pairs;
    END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_escrow_contracts_active_project_talent
    ON escrow_contracts (opportunity_id, talent_id)
    WHERE opportunity_id <> 'direct_hire'
      AND escrow_status <> 'refunded';