-- Moderation of public flashcard sets: learners report a public set once each; an admin takes it off the public
-- list (moderated_at, the owner cannot publish it again until an admin allows it) or dismisses the reports.
ALTER TABLE flashcard_sets ADD COLUMN moderated_at DATETIME NULL;

CREATE TABLE IF NOT EXISTS flashcard_set_reports (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    set_id INT NOT NULL,
    user_id INT NOT NULL,
    reason VARCHAR(16) NOT NULL,
    note VARCHAR(500) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'open',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY flashcard_set_reports_once (set_id, user_id),
    KEY flashcard_set_reports_open (status, set_id),
    CONSTRAINT flashcard_set_reports_set_fk FOREIGN KEY (set_id) REFERENCES flashcard_sets(id) ON DELETE CASCADE,
    CONSTRAINT flashcard_set_reports_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
