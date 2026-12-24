-- Run with psql -X -v ON_ERROR_STOP=1 -f before public release.
-- Only checks visible demo markers. Editorial approval is still required.
BEGIN READ ONLY;
DO $check$
DECLARE
  item record;
  total bigint := 0;
BEGIN
  FOR item IN
    SELECT 'lessons' AS category, count(*) AS hits FROM lessons
      WHERE status = 'PUBLISHED' AND title ILIKE '%[DEMO]%'
    UNION ALL
    SELECT 'lesson_resources', count(*) FROM lesson_resources r
      JOIN lessons l ON l.id = r.lesson_id
      WHERE l.status = 'PUBLISHED'
        AND (r.title ILIKE '%[DEMO]%' OR r.storage_key LIKE 'demo/%')
    UNION ALL
    SELECT 'experiments', count(*) FROM experiments
      WHERE status = 'PUBLISHED' AND title ILIKE '%[DEMO]%'
    UNION ALL
    SELECT 'game_levels', count(*) FROM game_levels
      WHERE status = 'PUBLISHED' AND title ILIKE '%[DEMO]%'
    UNION ALL
    SELECT 'quizzes', count(*) FROM quizzes
      WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC' AND title ILIKE '%[DEMO]%'
  LOOP
    RAISE NOTICE '%: %', item.category, item.hits;
    total := total + item.hits;
  END LOOP;
  IF total > 0 THEN
    RAISE EXCEPTION 'Release blocked: % published demo items', total;
  END IF;
END
$check$;
ROLLBACK;
