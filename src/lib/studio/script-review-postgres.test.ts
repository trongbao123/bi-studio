import { sql, type SQL } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { db } from "@/db";
import { LIFE_GENRE } from "@/lib/story/life";
import { LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_RUBRIC } from "@/lib/story/life-doctor";
import { loadReviewPage } from "./script-review-query";

// Shadow production table names with read-only fixtures scoped to the SELECT.
it.skipIf(!process.env.SCRIPT_REVIEW_TEST_DATABASE_URL)("chooses valid latest jobs before score filtering, ordering and pagination", async () => {
  vi.stubEnv("DB_URL", process.env.SCRIPT_REVIEW_TEST_DATABASE_URL);
  const database = db();
  const execute = database.execute.bind(database);
  const breakdown = Object.fromEntries(LIFE_DOCTOR_RUBRIC.map(axis => [axis.id, axis.max]));
  const verdict = JSON.stringify({ score: LIFE_DOCTOR_PASS_SCORE - 1, issues: [], breakdown });
  const fixtures = sql`with series(id, genre, channel) as (values (1, ${LIFE_GENRE}::text, 'doi')),
    chapters as (select n as id, n as number, 'Chương ' || n as title, 1 as series_id from generate_series(1, 22) n),
    videos(id, chapter_id) as (select null::int, null::int where false),
    crew_jobs(id, chapter_id, video_id, role, status, model, finished_at, output) as (
      select n, n, null::int, 'critic', 'done', 'model', timestamp '2026-12-10', ${verdict}::jsonb from generate_series(1, 22) n
      union all select 23, 1, null, 'critic', 'done', 'model', timestamp '2026-12-11', ${verdict}::jsonb || jsonb_build_object('score', ${LIFE_DOCTOR_PASS_SCORE}::int)
      union all select 24, 2, null, 'critic', 'done', 'model', timestamp '2026-12-11', ${verdict}::jsonb || '{"breakdown":{}}'::jsonb)`;
  const spy = vi.spyOn(database, "execute").mockImplementation(query =>
    execute(sql`${fixtures} select * from (${query as SQL}) result`));
  try {
    const below = await loadReviewPage({ channel: "doi", score: "below", sort: "lowest" }, 1);
    expect(below.reviews.map(row => row.chapterId)).toEqual(Array.from({ length: 20 }, (_, i) => 22 - i));
    expect(below.hasNext).toBe(true);
    const second = await loadReviewPage({ score: "below" }, 2);
    expect(second.reviews.map(row => row.chapterId)).toEqual([2]);
    expect(second.hasNext).toBe(false);
    expect((await loadReviewPage({ sort: "lowest" }, 2)).reviews.map(row => row.chapterId)).toEqual([2, 1]);
    expect((await loadReviewPage({ channel: "khac" }, 1)).reviews).toEqual([]);
  } finally {
    spy.mockRestore();
    vi.unstubAllEnvs();
  }
});
