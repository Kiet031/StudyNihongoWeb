-- Spaced review of flashcards (services/flashcardReview.js). Each studied card gets its next review time and the
-- SM-2 state that sets it. srs_due is epoch milliseconds, so "due" never depends on the database time zone.
ALTER TABLE user_progress
    ADD COLUMN srs_due BIGINT UNSIGNED NULL,
    ADD COLUMN srs_interval INT NOT NULL DEFAULT 0,
    ADD COLUMN srs_ease SMALLINT NOT NULL DEFAULT 250,
    ADD COLUMN srs_reps SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN srs_lapses SMALLINT NOT NULL DEFAULT 0,
    ADD KEY user_progress_due (user_id, srs_due);

-- Cards studied before this migration join the schedule: still learning → due at once, known → a day after
-- their last review.
UPDATE user_progress
SET srs_interval = IF(is_known = 1, 1, 0),
    srs_reps = IF(is_known = 1, 1, 0),
    srs_due = UNIX_TIMESTAMP(IFNULL(last_reviewed, NOW())) * 1000 + IF(is_known = 1, 86400000, 0)
WHERE is_known IS NOT NULL AND srs_due IS NULL;
