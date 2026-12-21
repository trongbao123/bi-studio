import { eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos } from "@/db/schema";
import { readVideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { insightsBySeries, type SeriesInsight, type SeriesVideoRef } from "./shelf-view";

/**
 * Lượt xem, CTR, giữ chân của từng bộ, đọc từ snapshot đã đồng bộ (không gọi YouTube).
 * @returns map bộ → số liệu
 */
export async function loadSeriesViews(): Promise<Map<number, SeriesInsight>> {
  const rows = await db().select({ seriesId: chapters.seriesId, youtubeVideoId: videos.youtubeVideoId })
    .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(isNotNull(videos.youtubeVideoId));
  const refs: SeriesVideoRef[] = rows.flatMap((row) => (row.youtubeVideoId === null ? [] : [{ seriesId: row.seriesId, youtubeVideoId: row.youtubeVideoId }]));
  const snapshot = await readVideoInsightsSnapshot();

  return insightsBySeries(refs, snapshot);
}
