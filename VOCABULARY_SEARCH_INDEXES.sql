-- Chọn cơ sở dữ liệu của Nihongo trước khi chạy.
-- Tạo index trên từ tiếng Nhật và cách đọc nếu database chưa có index tương đương.

SET @word_index_sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'vocabularies'
          AND column_name = 'word' AND seq_in_index = 1 AND sub_part IS NULL
    ),
    'SELECT ''word: index already exists'' AS result',
    'ALTER TABLE vocabularies ADD INDEX idx_word (word)'
);
PREPARE vocabulary_word_index FROM @word_index_sql;
EXECUTE vocabulary_word_index;
DEALLOCATE PREPARE vocabulary_word_index;

SET @reading_index_sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'vocabularies'
          AND column_name = 'reading' AND seq_in_index = 1 AND sub_part IS NULL
    ),
    'SELECT ''reading: index already exists'' AS result',
    'ALTER TABLE vocabularies ADD INDEX idx_reading (reading)'
);
PREPARE vocabulary_reading_index FROM @reading_index_sql;
EXECUTE vocabulary_reading_index;
DEALLOCATE PREPARE vocabulary_reading_index;
