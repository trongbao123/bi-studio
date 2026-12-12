import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import { visibleChannelFilter } from "@/lib/channel-filter";

/** Điểm chấm của một video chờ duyệt; null = chưa có điểm đó. */
export type ReviewScores = { qc: number | null; doctor: number | null };

/**
 * Điểm QC (cột `videos.qc.score`) và điểm Script Doctor (lượt `critic` mới nhất của chương, `crew_jobs.score`)
 * cho các video đã chọn — chỉ SELECT, một truy vấn cho cả nhóm.
 */
export async function reviewScores(videoIds: number[]): Promise<Map<number, ReviewScores>> {
  if (!videoIds.length) return new Map();
  const doctorScore = sql<number | null>`(select ${crewJobs.score} from ${crewJobs} where "crew_jobs"."chapter_id" = "videos"."chapter_id" and ${crewJobs.role} = 'critic' and ${crewJobs.score} is not null order by ${crewJobs.id} desc limit 1)`;
  const qcScore = sql<number | null>`case when jsonb_typeof(${videos.qc}->'score') = 'number' then (${videos.qc}->>'score')::double precision end`;
  const rows = await db().select({ id: videos.id, qc: qcScore, doctor: doctorScore }).from(videos).where(inArray(videos.id, videoIds));
  return new Map(rows.map((row) => [row.id, { qc: row.qc, doctor: row.doctor }]));
}

/** Giờ hẹn đăng của video dài từ `since` trở đi (đã lên lịch YouTube) — nguyên liệu cho dải lịch 7 ngày. */
export async function scheduledPublishAts(channel: string | null, since: Date): Promise<Date[]> {
  const rows = await db()
    .select({ publishAt: videos.publishAt })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(visibleChannelFilter(channel), eq(videos.uploadStatus, "scheduled"), gte(videos.publishAt, since), sql`${videos.meta}->'shortClip' is null`))
    .orderBy(desc(videos.publishAt));
  return rows.flatMap((row) => (row.publishAt ? [row.publishAt] : []));
}
