import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, crewJobs, videos, type Video } from "@/db/schema";
import { rewriteProgressIfPending } from "./rewrite-lock";
import type { RewriteProgress } from "./rewrite-state";

export type SeriesCover = { videoId: number; version: number | null };

/** Bìa bộ truyện: thumbnail của video mới nhất trong bộ có thumbnail; null = chưa có video nào có ảnh. */
export async function seriesCover(seriesId: number): Promise<SeriesCover | null> {
  const [row] = await db()
    .select({ id: videos.id, assets: videos.assets })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(and(eq(chapters.seriesId, seriesId), sql`${videos.assets} ? 'thumbnail.jpg'`))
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

export type ChapterMainVideo = { id: number; status: Video["status"]; youtubeVideoId: string | null; rewriteHeld: boolean; pendingAssetCleanup: boolean; rewriteProgress: RewriteProgress | null };

/** Video dài mới nhất của chương (bỏ bản gộp và Short) + cờ đang chờ viết lại truyện (`meta.slimRewriting`); null = chương chưa có video. */
export async function chapterMainVideo(chapterId: number): Promise<ChapterMainVideo | null> {
  const [row] = await db()
    .select({ id: videos.id, status: videos.status, youtubeVideoId: videos.youtubeVideoId, rewriteHeld: sql<boolean>`coalesce(${videos.meta}->>'slimRewriting' = 'true', false)`, pendingAssetCleanup: sql<boolean>`coalesce(${videos.meta}->>'pendingAssetCleanup' = 'true', false)` })
    .from(videos)
    .where(and(eq(videos.chapterId, chapterId), sql`${videos.meta}->'compilation' is null and ${videos.meta}->'shortClip' is null`))
    .orderBy(desc(videos.id))
    .limit(1);
  if (!row) return null;
  return { ...row, rewriteProgress: await rewriteProgressIfPending(row.id, row.pendingAssetCleanup) };
}
