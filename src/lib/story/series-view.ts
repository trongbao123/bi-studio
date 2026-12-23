import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { editableHeldChapter } from "./held-chapter-edit";
import { chapters, crewJobs, series, videos } from "@/db/schema";

export type SeriesCover = { videoId: number; version: number | null };

/** Bìa bộ truyện: thumbnail của video mới nhất trong bộ có thumbnail; null = chưa có video nào có ảnh. */
export async function seriesCover(seriesId: number): Promise<SeriesCover | null> {
  const [row] = await db()
    .select({ id: videos.id, assets: videos.assets })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(and(eq(chapters.seriesId, seriesId), sql`${videos.assets} ? 'thumbnail.jpg'`, sql`${videos.meta}->>'elderRewriteState' is distinct from 'superseded'`))
    .orderBy(desc(videos.id))
    .limit(1);
  return row ? { videoId: row.id, version: row.assets?.["thumbnail.jpg"] ?? null } : null;
}

/** Điểm của lượt `critic` mới nhất của từng chương (bảng `crew_jobs`, khoá `crew_jobs.chapter_id`) — chỉ SELECT, một truy vấn. */
export async function latestCriticScores(chapterIds: number[]): Promise<Map<number, number>> {
  if (!chapterIds.length) return new Map();
  const rows = await db()
    .selectDistinctOn([crewJobs.chapterId], { chapterId: crewJobs.chapterId, score: crewJobs.score })
    .from(crewJobs)
    .where(and(inArray(crewJobs.chapterId, chapterIds), eq(crewJobs.role, "critic"), isNotNull(crewJobs.score)))
    .orderBy(crewJobs.chapterId, desc(crewJobs.id));
  return new Map(rows.flatMap((row) => (row.chapterId === null || row.score === null ? [] : [[row.chapterId, row.score] as const])));
}

/** Latest noncompilation release and the rewrite step shown to its owner. */
export type ChapterMainVideo = {
  /** Safe to edit the approved script before the first export. */
  editableChapter: boolean;
  /** Lý do bị giữ đã lưu cùng video (`meta.holdReason`, không có thì lỗi gần nhất). */
  holdReason: string | null;
  /** Video route identity. */
  id: number;
  /** Current render state. */
  status: string;
  /** Whether rendering is held for story work. */
  rewriteHeld: boolean;
  /** Current elder rewrite step, absent for ordinary rewrites. */
  rewriteState: string | null;
  /** Final opening assessment saved with the held candidate. */
  elderOpeningWarning: string | null;
};

/** Video dài mới nhất của chương (bỏ bản gộp và Short) + cờ đang chờ viết lại truyện (`meta.slimRewriting`); null = chương chưa có video. */
export async function chapterMainVideo(chapterId: number): Promise<ChapterMainVideo | null> {
  const [row] = await db()
    .select({ id: videos.id, status: videos.status, editableChapter: editableHeldChapter,
      holdReason: sql<string | null>`coalesce(${videos.meta}->>'holdReason', ${videos.error})`, rewriteHeld: sql<boolean>`coalesce(${videos.meta}->>'slimRewriting' = 'true', false)
      or exists (select 1 from life_elder_rewrites q where q.chapter_id=${videos.chapterId} and q.state<>'approved')`,
      elderOpeningWarning: sql<string | null>`${videos.meta}->>'elderOpeningWarning'`,
      rewriteState: sql<string | null>`coalesce((select q.state from life_elder_rewrites q where q.chapter_id=${videos.chapterId} and q.state<>'approved'),${videos.meta}->>'elderRewriteState')` })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(videos.chapterId, chapterId), sql`${videos.meta}->'compilation' is null and ${videos.meta}->'shortClip' is null`, sql`${videos.meta}->>'elderRewriteState' is distinct from 'superseded'`))
    .orderBy(desc(videos.id))
    .limit(1);
  return row ?? null;
}
