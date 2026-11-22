-- Chạy một lần trên database đang phục vụ ứng dụng trước khi deploy code tra cứu mới.
-- Migration này không backfill dữ liệu và không gọi Gemini; dữ liệu sẽ được bổ sung
-- lười theo từng từ ở lần tra cứu đầu tiên sau khi migration hoàn tất.
-- han_tu lưu âm Hán-Việt (ví dụ 残念 -> TÀN NIỆM), còn word vẫn giữ chữ Nhật gốc.
-- roles là tên loại từ đầy đủ bằng tiếng Việt do Gemini chuẩn hóa và cập nhật lại.

ALTER TABLE vocabularies
    ADD COLUMN han_tu VARCHAR(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER word,
    ADD COLUMN jlpt_level VARCHAR(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER roles,
    ADD COLUMN examples_ja TEXT COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER jlpt_level,
    ADD COLUMN examples_vi TEXT COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER examples_ja;
