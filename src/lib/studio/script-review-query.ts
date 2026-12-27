import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { Video } from "@/db/schema";
import { SCRIPT_ISSUE_KINDS } from "@/lib/story/editor";
import { LIFE_GENRE } from "@/lib/story/life";
import { LIFE_DOCTOR_LEGACY_RUBRIC, LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_RUBRIC } from "@/lib/story/life-doctor";
import { scriptReviewFromJob, type ReviewFilters } from "./script-review";

export const REVIEW_PAGE_SIZE = 20;

const reviewJobs = sql`from crew_jobs j
  left join videos source on source.id = j.video_id
  join chapters c on c.id = coalesce(j.chapter_id, source.chapter_id)
  join series s on s.id = c.series_id`;

const doctorJobs = sql`s.genre = ${LIFE_GENRE} and j.role = 'critic' and j.status = 'done'
  and j.output ? 'breakdown'`;

function rubricMatches(rubric: readonly { id: string }[]) {
  const keys = sql.join(rubric.map(axis => sql`${axis.id}`), sql`, `);
  return sql`(j.output->'breakdown' ?& array[${keys}]
    and (j.output->'breakdown') - array[${keys}] = '{}'::jsonb)`;
}

// Validate saved evidence before DISTINCT ON so an incomplete job cannot hide a chapter.
const validReview = sql`case when jsonb_typeof(j.output->'breakdown') = 'object'
    and jsonb_typeof(j.output->'issues') = 'array' and jsonb_typeof(j.output->'score') = 'number'
  then (j.output->>'score')::numeric between 0 and 100
    and (${rubricMatches(LIFE_DOCTOR_RUBRIC)} or ${rubricMatches(LIFE_DOCTOR_LEGACY_RUBRIC)})
    and not jsonb_path_exists(j.output, '$.breakdown.* ? (@.type() != "number")')
    and (not (j.output ? 'axisReasons') or (jsonb_typeof(j.output->'axisReasons') = 'object'
      and not jsonb_path_exists(j.output, '$.axisReasons.* ? (@.type() != "string")')))
    and ${sql.join(["disqualifiers", "reasons", "bibleConflicts"].map(key => sql`
      (not (j.output ? ${key}) or (jsonb_typeof(j.output->${key}::text) = 'array'
        and not jsonb_path_exists(j.output->${key}::text, '$[*] ? (@.type() != "string")')))`), sql` and `)}
    and not exists (select from jsonb_array_elements(j.output->'issues') issue where
      (jsonb_typeof(issue->'note') = 'string'
        and issue->>'kind' in (${sql.join(SCRIPT_ISSUE_KINDS.map(kind => sql`${kind}`), sql`, `)})
        and case when jsonb_typeof(issue->'para') = 'number' then (issue->>'para')::numeric between ${Number.MIN_SAFE_INTEGER} and ${Number.MAX_SAFE_INTEGER}
          and mod((issue->>'para')::numeric, 1) = 0 else false end
        and (not (issue ? 'excerpt') or jsonb_typeof(issue->'excerpt') = 'string')
        and case when jsonb_typeof(issue->'act') = 'number'
          then (issue->>'act')::numeric between 1 and ${Number.MAX_SAFE_INTEGER} and mod((issue->>'act')::numeric, 1) = 0
          else issue->>'act' is null end) is not true)
  else false end`;

type ReviewSummary = {
  chapterId: number; number: number; title: string; channel: string; score: number;
  disqualified: boolean; model: string | null; finishedAt: string | null;
};

export async function loadReviewPage(filters: ReviewFilters, page: number) {
  const conditions = [];
  if (filters.score === "below") conditions.push(sql`score < ${LIFE_DOCTOR_PASS_SCORE}`);
  if (filters.score === "pass") conditions.push(sql`score >= ${LIFE_DOCTOR_PASS_SCORE}`);
  const rows = await db().execute<ReviewSummary>(sql`
    with latest as (select distinct on (c.id) c.id as "chapterId", c.number, c.title, s.channel,
      (j.output->>'score')::float8 as score, coalesce(jsonb_array_length(j.output->'disqualifiers'), 0) > 0 as disqualified,
      j.id, j.model, j.finished_at as "finishedAt"
      ${reviewJobs} where ${doctorJobs} and ${validReview}
      ${filters.channel ? sql`and s.channel = ${filters.channel}` : sql.empty()}
      order by c.id, j.finished_at desc nulls last, j.id desc)
    select * from latest ${conditions.length ? sql`where ${sql.join(conditions, sql` and `)}` : sql.empty()}
    order by ${filters.sort === "lowest" ? sql`score, ` : sql.empty()} "finishedAt" desc nulls last, id desc
    limit ${REVIEW_PAGE_SIZE + 1} offset ${(page - 1) * REVIEW_PAGE_SIZE}`);
  return { reviews: rows.slice(0, REVIEW_PAGE_SIZE), hasNext: rows.length > REVIEW_PAGE_SIZE };
}

export function reviewChannels() {
  return db().execute<{ channel: string }>(sql`select distinct s.channel ${reviewJobs}
    where ${doctorJobs} and ${validReview} order by s.channel`);
}

/**
 * Phân biệt chương chưa được chấm với chương không tồn tại.
 * @param chapterId - Id chương.
 * @returns `true` khi có chương này.
 */
export async function chapterExists(chapterId: number): Promise<boolean> {
  const rows = await db().execute(sql`select 1 from chapters where id = ${chapterId}`);

  return rows.length > 0;
}

export async function loadChapterReviews(chapterId: number) {
  const rows = await db().execute<Omit<ReviewSummary, "score" | "disqualified"> & {
    jobId: number; videoId: number | null; status: Video["status"] | null; output: unknown;
  }>(sql`select c.id as "chapterId", c.title, c.number, s.channel, j.id as "jobId",
    j.model, j.finished_at as "finishedAt", j.output, v.id as "videoId", v.status
    ${reviewJobs}
    left join lateral (select id, status from videos where chapter_id = c.id
      order by (id = j.video_id) desc, id desc limit 1) v on true
    where c.id = ${chapterId} and ${doctorJobs}
    order by j.finished_at desc nulls last, j.id desc`);
  return rows.map(row => scriptReviewFromJob({
    ...row, finishedAt: row.finishedAt ? new Date(row.finishedAt + "Z") : null,
  })).filter(review => review !== null);
}
