-- Bài tập mỗi ngày (services/dailyExercise.js): mỗi dòng là một ván của người học, `round` là ván thứ mấy trong ngày.
-- Chuỗi ngày học được tính từ các ngày có ván đã hoàn thành. `day` là số ngày kể từ 1970-01-01 theo giờ Việt Nam, nên
-- không phụ thuộc múi giờ của database.
-- Chạy trước khi triển khai code mới; thiếu bảng này thì chỉ trang Bài tập mỗi ngày không dùng được.
CREATE TABLE IF NOT EXISTS daily_exercises (
    user_id INT NOT NULL,
    day INT NOT NULL,
    round INT NOT NULL,
    questions JSON NOT NULL,
    completed_at_ms BIGINT UNSIGNED NULL,
    PRIMARY KEY (user_id, day, round),
    CONSTRAINT daily_exercises_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
