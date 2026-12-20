-- TiMu Design Vault: store server-generated watermarked preview key separately from locked master deliverable.

ALTER TABLE escrow_contracts
    ADD COLUMN IF NOT EXISTS deliverable_preview_s3_key TEXT;
