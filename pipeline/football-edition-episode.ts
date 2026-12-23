import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";

/** Chương và video duy nhất của khung. */
export interface FootballEpisode {
  chapterId: number;
  videoId: number;
}

interface EpisodeQuery extends FootballEpisode {
  key: string;
  connection?: ReturnType<typeof db>;
}

/**
 * Xác nhận chương và video của khung còn đó.
 * @param query - khoá khung và cặp id đã lưu
 * @returns cặp id còn sống
 * @throws Error khi chương hoặc video đã bị xoá
 */
export async function readFootballEpisode({ key, chapterId, videoId, connection = db() }: EpisodeQuery): Promise<FootballEpisode> {
  const found = await connection
    .select({ id: videos.id })
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.chapterId, chapterId)));
  if (found.length === 0) {
    throw new Error(`Chương #${chapterId} hoặc video #${videoId} của khung "${key}" đã bị xoá.`);
  }

  return { chapterId, videoId };
}
