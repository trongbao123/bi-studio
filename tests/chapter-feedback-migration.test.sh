#!/usr/bin/env bash
# Exercise the migration on an empty schema in a disposable PostgreSQL transaction.
set -euo pipefail
: "${OWNER_FEEDBACK_TEST_PORT:?Set the port of the local disposable PostgreSQL instance}"
{
  echo 'BEGIN;'
  for migration in drizzle/[0-9]*.sql; do cat "$migration"; echo; done
  cat <<'SQL'
INSERT INTO series (title,genre,premise,bible) VALUES ('Fixture','Chuyện đời','Fixture','') RETURNING id AS series_id \gset
INSERT INTO chapters (series_id,number,title,outline) VALUES (:series_id,1,'Fixture','Fixture') RETURNING id AS chapter_id \gset
INSERT INTO chapter_feedback (chapter_id,body) VALUES (:chapter_id,repeat('Đ',4000));
DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM chapter_feedback WHERE used_at IS NULL AND created_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Feedback should start unused and dated';
  END IF;
  BEGIN
    INSERT INTO chapter_feedback (chapter_id,body) VALUES ((SELECT max(id) FROM chapters),repeat('Đ',4001));
    RAISE EXCEPTION 'Oversize feedback was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $check$;
ROLLBACK;
SQL
} | psql -X -q -v ON_ERROR_STOP=1 -h localhost -p "$OWNER_FEEDBACK_TEST_PORT" -d life_elder_rewrite_test
