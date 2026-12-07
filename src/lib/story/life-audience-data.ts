import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos } from "@/db/schema";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { lifeAudienceBlock } from "./life-audience";

/** Chuyện đời: lượt xem thật của các video dài đã đăng trong bộ → khối số liệu cho prompt nghĩ đề tài ("" khi chưa đủ dữ liệu). */
export async function loadLifeAudience(seriesId: number): Promise<string> {
  const [rows, stats] = await Promise.all([
    db()
      .selectDistinctOn([videos.youtubeVideoId], {
        youtubeVideoId: videos.youtubeVideoId, title: sql<string>`coalesce(${videos.meta}->>'title', ${chapters.title})`, publishAt: videos.publishAt,
      })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .where(and(eq(chapters.seriesId, seriesId), sql`${videos.youtubeVideoId} is not null`, sql`${videos.publishAt} is not null`))
      .orderBy(videos.youtubeVideoId, desc(videos.durationSec)),
    readStatsSnapshot(),
  ]);
  return lifeAudienceBlock(rows.flatMap((r) => {
    const stat = r.youtubeVideoId ? stats.videos[r.youtubeVideoId] : undefined;
    return stat && r.publishAt ? [{ title: r.title, views: stat.views, publishedAt: r.publishAt }] : [];
  }));
}
