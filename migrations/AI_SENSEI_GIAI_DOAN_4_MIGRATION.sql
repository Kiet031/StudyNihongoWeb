-- Apply once to the existing database before enabling Phase 4 action endpoints.
-- Only proposal metadata is written before confirmation; folder writes are transactional.
CREATE TABLE IF NOT EXISTS ai_action_proposals (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id INT NOT NULL,
    action_type VARCHAR(32) NOT NULL,
    folder_name VARCHAR(100) NOT NULL,
    status VARCHAR(16) NOT NULL,
    request_id CHAR(36) NOT NULL,
    result_folder_id INT DEFAULT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    expires_at DATETIME(3) NOT NULL,
    completed_at DATETIME(3) DEFAULT NULL,
    KEY ai_action_user_status (user_id, status),
    KEY ai_action_expiry (expires_at),
    CONSTRAINT ai_action_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
