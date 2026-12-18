ALTER TABLE jlpt_exams
    ADD COLUMN is_public TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN exam_session CHAR(7) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    ADD KEY jlpt_exams_public_session (is_public, level, exam_session, id);

UPDATE jlpt_exams
SET exam_session = JSON_UNQUOTE(JSON_EXTRACT(document, '$.session'))
WHERE exam_session IS NULL
  AND JSON_UNQUOTE(JSON_EXTRACT(document, '$.session')) REGEXP '^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])$';
