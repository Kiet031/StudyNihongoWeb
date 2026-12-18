-- Changing a grade the same day (review.html, looking back at a card): the SM-2 state a card had before its last
-- answer, and when that answer was given (epoch ms), so the schedule can be worked out again from there.
-- Run before deploying the code that writes these columns: grading a card fails without them.
ALTER TABLE user_progress
    ADD COLUMN srs_prev JSON NULL,
    ADD COLUMN srs_prev_at BIGINT UNSIGNED NULL;
