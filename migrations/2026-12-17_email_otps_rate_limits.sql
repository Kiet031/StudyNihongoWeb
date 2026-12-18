-- Mã OTP đăng ký và bộ đếm giới hạn tần suất, lưu trong DB để chạy đúng trên Vercel (nhiều instance serverless).
-- Chạy một lần trên MySQL/TiDB trước khi triển khai mã mới.

CREATE TABLE IF NOT EXISTS email_otps (
    email VARCHAR(191) NOT NULL PRIMARY KEY,
    otp_hash BINARY(32) NOT NULL,
    expires_at_ms BIGINT NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    sent_at_ms BIGINT NOT NULL,
    window_start_ms BIGINT NOT NULL,
    sends_in_window INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rate_limits (
    bucket VARCHAR(191) NOT NULL PRIMARY KEY,
    window_start_ms BIGINT NOT NULL,
    hits INT NOT NULL DEFAULT 0,
    KEY rate_limits_window (window_start_ms)
);
