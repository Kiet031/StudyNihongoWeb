-- Nghe qua video: YouTube videos an admin has collected for learners to watch and listen to (public/VideoUI).
-- The video itself stays on YouTube. level, topic and intro are Hanano's own; title, channel, duration_seconds and
-- hd_thumbnail come from the YouTube Data API at fetched_at_ms and are fetched again every day, because YouTube lets a
-- site keep them for 30 days at most. status says why a video is hidden (services/listeningVideos.js).
CREATE TABLE IF NOT EXISTS listening_videos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    youtube_id CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    title VARCHAR(200) NOT NULL,
    channel VARCHAR(200) NOT NULL,
    duration_seconds INT NOT NULL,
    hd_thumbnail TINYINT(1) NOT NULL DEFAULT 0,
    level CHAR(2) CHARACTER SET ascii NOT NULL,
    topic VARCHAR(40) NOT NULL,
    intro VARCHAR(300) NOT NULL,
    status VARCHAR(16) CHARACTER SET ascii NOT NULL DEFAULT 'ok',
    fetched_at_ms BIGINT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY listening_videos_youtube_id (youtube_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
