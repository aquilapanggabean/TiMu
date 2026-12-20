-- Soft-close a conversation after "Tidak Sepakat" so neither party can keep
-- messaging in a thread the system announced as closed. History stays readable.
-- The column is cleared again when the employer re-engages (open-chat, ACC,
-- unlock) or a contract offer is attached to the conversation.
ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
