-- Apply after AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql and AI_SENSEI_GIAI_DOAN_5_MIGRATION.sql.
-- A row is written when card progress or a match score is saved successfully.
ALTER TABLE ai_action_proposals ADD COLUMN auth_attempts INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS ai_study_events (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    set_id INT NOT NULL,
    card_id INT DEFAULT NULL,
    activity_type VARCHAR(16) NOT NULL,
    studied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY ai_study_user_time (user_id, studied_at),
    KEY ai_study_set_time (set_id, studied_at),
    CONSTRAINT ai_study_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT ai_study_set_fk FOREIGN KEY (set_id) REFERENCES flashcard_sets(id) ON DELETE CASCADE,
    CONSTRAINT ai_study_card_fk FOREIGN KEY (card_id) REFERENCES flashcards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
