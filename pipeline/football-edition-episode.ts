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

/** Câu nói rõ chương hay video của khung đã mất. */
export function footballEpisodeGoneReason({ key, chapterId, videoId }: EpisodeQuery): string {
  const reason = `Chương #${chapterId} hoặc video #${videoId} của khung "${key}" đã bị xoá.`;

  return reason;
}

/**
 * Chương và video của khung nếu cả hai còn đó.
 * @param query - khoá khung và cặp id đã lưu
 * @returns null khi đã bị xoá
 */
export async function findFootballEpisode({ chapterId, videoId, connection = db() }: EpisodeQuery): Promise<FootballEpisode | null> {
  const found = await connection
    .select({ id: videos.id })
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.chapterId, chapterId)));

  return found.length > 0 ? { chapterId, videoId } : null;
}

/**
 * Như `findFootballEpisode` nhưng coi mất là lỗi.
 * @param query - khoá khung và cặp id đã lưu
 * @returns cặp id còn sống
 * @throws Error khi chương hoặc video đã bị xoá
 */
export async function readFootballEpisode(query: EpisodeQuery): Promise<FootballEpisode> {
  const episode = await findFootballEpisode(query);
  if (!episode) {
    const reason = footballEpisodeGoneReason(query);
    throw new Error(reason);
  }

  return episode;
}
