-- Cấp độ JLPT cho bài tập mỗi ngày (services/dailyExercise.js): cấp người học đã chọn, và cấp của từng ván đã tạo.
-- NULL là chưa chọn, hoặc ván tạo trước khi có cấp độ. Chạy sau 2026-12-23_daily_exercises.sql và trước khi triển khai
-- code mới; thiếu hai cột này thì chỉ trang Bài tập mỗi ngày không dùng được.
ALTER TABLE users ADD COLUMN jlpt_level CHAR(2) NULL;
ALTER TABLE daily_exercises ADD COLUMN level CHAR(2) NULL;
