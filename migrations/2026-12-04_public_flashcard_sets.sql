-- Public flashcard sets: an owner can publish a set for anyone to browse, try and copy into their own library.
-- source_set_id records the set a copy was made from (a snapshot: later edits to the source do not follow).
ALTER TABLE flashcard_sets
    ADD COLUMN is_public TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN published_at DATETIME NULL,
    ADD COLUMN source_set_id INT NULL,
    ADD COLUMN copy_count INT NOT NULL DEFAULT 0,
    ADD KEY flashcard_sets_public (is_public, published_at);
