-- Japanese pronunciation through Azure Speech: synthesized clips are kept so each text is billed once,
-- and the monthly character count keeps the free tier (F0, 0.5M characters) from being exceeded.
CREATE TABLE IF NOT EXISTS tts_audio (
    id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    voice VARCHAR(64) CHARACTER SET ascii NOT NULL,
    text VARCHAR(500) NOT NULL,
    audio MEDIUMBLOB NOT NULL,
    created_at BIGINT UNSIGNED NOT NULL
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tts_usage (
    month CHAR(7) CHARACTER SET ascii PRIMARY KEY,
    chars INT NOT NULL DEFAULT 0,
    blocked_until BIGINT UNSIGNED NOT NULL DEFAULT 0
);
