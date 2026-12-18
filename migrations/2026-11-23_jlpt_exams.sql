CREATE TABLE IF NOT EXISTS jlpt_exams (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    revision INT UNSIGNED NOT NULL,
    operation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    title VARCHAR(160) NOT NULL,
    level CHAR(2) NOT NULL,
    status ENUM('draft', 'reviewed') NOT NULL,
    question_count SMALLINT UNSIGNED NOT NULL,
    reviewed_count SMALLINT UNSIGNED NOT NULL,
    missing_count SMALLINT UNSIGNED NOT NULL,
    storage_bytes BIGINT UNSIGNED NOT NULL,
    original_bytes BIGINT UNSIGNED NOT NULL,
    document JSON NOT NULL,
    assets JSON NOT NULL,
    created_by INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY jlpt_exams_updated (updated_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jlpt_exam_questions (
    exam_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    position SMALLINT UNSIGNED NOT NULL,
    section VARCHAR(16) DEFAULT NULL,
    group_number SMALLINT UNSIGNED DEFAULT NULL,
    question_number SMALLINT UNSIGNED DEFAULT NULL,
    correct_choice TINYINT UNSIGNED DEFAULT NULL,
    content JSON NOT NULL,
    PRIMARY KEY (exam_id, position),
    KEY jlpt_exam_questions_group (exam_id, section, group_number, question_number),
    CONSTRAINT jlpt_exam_questions_exam_fk FOREIGN KEY (exam_id) REFERENCES jlpt_exams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
