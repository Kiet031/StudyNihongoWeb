-- GEM và đồ trong cửa hàng (services/dailyExercise.js cộng, services/gemShop.js trừ). Mỗi dòng là một lần cộng hoặc trừ,
-- số dư là tổng cột amount.
--   reason 'round': xong một ván, ref là '<day>-<round>' nên mỗi ván chỉ cộng một lần.
--   reason 'buy': mua một món, ref là id trong public/DailyUI/shop-items.js; bùa mua được nhiều lần nên có thêm số thứ tự.
--   placed: 1 là món đang ở chỗ của nó trong phòng, 2 là đang dùng ở mọi trang của web, 3 là cả hai, 0 là nằm trong kho.
-- Chạy sau hai migration ngày 2026-12-23 và trước khi triển khai code mới; thiếu bảng này thì Bài tập mỗi ngày không dùng được.
CREATE TABLE IF NOT EXISTS gem_entries (
    user_id INT NOT NULL,
    reason VARCHAR(16) NOT NULL,
    ref VARCHAR(32) NOT NULL,
    amount INT NOT NULL,
    placed TINYINT NOT NULL DEFAULT 0,
    created_at_ms BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, reason, ref),
    CONSTRAINT gem_entries_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
