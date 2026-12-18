CREATE TABLE IF NOT EXISTS reading_news_articles (
    id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    feed VARCHAR(24) CHARACTER SET ascii NOT NULL,
    guid_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    publisher_key VARCHAR(64) CHARACTER SET ascii NOT NULL,
    publisher VARCHAR(160) NOT NULL,
    level VARCHAR(8) CHARACTER SET ascii NOT NULL,
    topics VARCHAR(200) CHARACTER SET ascii NOT NULL,
    title VARCHAR(500) NOT NULL,
    summary VARCHAR(700) NOT NULL,
    url VARCHAR(2048) NOT NULL,
    origin_url VARCHAR(2048) NOT NULL,
    image_url VARCHAR(2048) NOT NULL,
    audio_url VARCHAR(2048) NOT NULL,
    excerpt_html TEXT NOT NULL,
    reader_candidate TINYINT(1) NOT NULL,
    reader_html MEDIUMTEXT DEFAULT NULL,
    reader_checked_at BIGINT UNSIGNED DEFAULT NULL,
    published_at BIGINT UNSIGNED DEFAULT NULL,
    seen_at BIGINT UNSIGNED NOT NULL,
    UNIQUE KEY reading_news_guid (guid_key),
    KEY reading_news_date (published_at, id),
    KEY reading_news_level_date (level, published_at, id),
    KEY reading_news_publisher_date (publisher_key, published_at, id),
    KEY reading_news_seen (seen_at)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reading_news_sync (
    feed VARCHAR(24) CHARACTER SET ascii PRIMARY KEY,
    next_attempt_at BIGINT UNSIGNED NOT NULL DEFAULT 0,
    lease CHAR(36) CHARACTER SET ascii DEFAULT NULL,
    synced_at BIGINT UNSIGNED DEFAULT NULL,
    latest_article_at BIGINT UNSIGNED DEFAULT NULL,
    etag VARCHAR(500) DEFAULT NULL,
    last_modified VARCHAR(100) DEFAULT NULL,
    failed TINYINT(1) NOT NULL DEFAULT 0
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reading_news_search_cache (
    cache_key CHAR(64) CHARACTER SET ascii PRIMARY KEY,
    results JSON NOT NULL,
    expires_at BIGINT UNSIGNED NOT NULL,
    KEY reading_news_search_expiry (expires_at)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reading_news_search_limit (
    id TINYINT UNSIGNED PRIMARY KEY,
    day_number INT UNSIGNED NOT NULL,
    request_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    next_attempt_at BIGINT UNSIGNED NOT NULL DEFAULT 0
);
