import { and, eq, desc, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { currentLegacyShort, currentPublicationMeta, RECENT_PUBLISHED_EPISODES_PER_CHANNEL } from "@/lib/youtube-stats";
import type { EpisodeRow } from "./channel-page-model";

/** Dòng truy vấn đã xếp hạng, còn cột thứ hạng. */
type RankedEpisode = EpisodeRow & {
  /** Thứ hạng của tập trong kênh, tập mới nhất là 1. */
  position: number;
};

/**
 * Bỏ cột thứ hạng khỏi dòng truy vấn.
 * @param ranked - dòng truy vấn
 * @returns tập đã đăng
 */
function toEpisodeRow(ranked: RankedEpisode): EpisodeRow {
  const { id, title, channel, long, url, short, meta, durationSec, publishAt } = ranked;

  return { id, title, channel, long, url, short, meta, durationSec, publishAt };
}

/**
 * Các tập đã có bản đăng YouTube gần nhất của mỗi kênh đang chạy, bằng một truy vấn xếp hạng theo kênh.
 * @returns tối đa 50 tập mỗi kênh, tập mới trước
 */
export async function readPublishedEpisodes(): Promise<EpisodeRow[]> {
  const hasPublication = or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeShortId), isNotNull(videos.youtubeUrl));
  const ranked = db()
    .select({
      id: videos.id, title: chapters.title, channel: series.channel, long: videos.youtubeVideoId, url: videos.youtubeUrl,
      short: currentLegacyShort, meta: currentPublicationMeta, durationSec: videos.durationSec, publishAt: videos.publishAt,
      position: sql<number>`row_number() over (partition by ${series.channel} order by ${videos.id} desc)`.as("episode_position"),
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(inArray(series.channel, [...ACTIVE_CHANNELS]), hasPublication))
    .as("ranked_episodes");
  const rows = await db().select().from(ranked).where(lte(ranked.position, RECENT_PUBLISHED_EPISODES_PER_CHANNEL)).orderBy(desc(ranked.id));

  const episodes = rows.map(toEpisodeRow);

  return episodes;
}
