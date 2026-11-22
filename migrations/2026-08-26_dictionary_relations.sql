-- Chạy sau migrations/2026-08-26_dictionary_search_metadata.sql trên database
-- đang phục vụ ứng dụng trước khi deploy code tra cứu đồng nghĩa/trái nghĩa.
-- Migration này chỉ tạo cột; dữ liệu được bổ sung lười bằng Gemini khi người dùng tra cứu.
-- Mỗi cột chứa JSON dạng mảng theo nhóm nghĩa:
--   [ [ {"word":"...","reading":"...","meaning":"..."} ], [] ]
-- Phần tử ngoài cùng khớp thứ tự với các nhóm nghĩa trong meaning_vi.
-- Mảng rỗng có nghĩa là đã kiểm tra và từ đó không có quan hệ đáng tin cậy,
-- nhờ vậy hệ thống không gọi Gemini lặp lại cho cùng một từ.

ALTER TABLE vocabularies
    ADD COLUMN synonyms TEXT COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER examples_vi,
    ADD COLUMN antonyms TEXT COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER synonyms;
