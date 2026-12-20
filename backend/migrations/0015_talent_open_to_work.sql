-- Allow talents to toggle Open to Work status so employers cannot discover or invite talents who opt out.

ALTER TABLE talent_profiles
    ADD COLUMN IF NOT EXISTS open_to_work BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_talent_profiles_open_to_work
    ON talent_profiles (open_to_work, first_quest_completed, candidate_code, user_id)
    WHERE open_to_work = TRUE AND first_quest_completed = TRUE;
