-- Nghe qua video: one video can suit several JLPT levels. level keeps them easiest first, separated by commas: N5,N4.
-- The videos already listed keep their level. The code before this change also works with the wider column, so run this
-- before deploying the new code.
ALTER TABLE listening_videos MODIFY level VARCHAR(14) CHARACTER SET ascii NOT NULL;
