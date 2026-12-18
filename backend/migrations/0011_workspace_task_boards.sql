-- Shared real-time project management board state per Escrow contract
CREATE TABLE IF NOT EXISTS workspace_task_boards (
    contract_id TEXT PRIMARY KEY REFERENCES escrow_contracts(id) ON DELETE CASCADE,
    board_json JSONB NOT NULL,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_task_boards_updated_at
    ON workspace_task_boards(updated_at DESC);
