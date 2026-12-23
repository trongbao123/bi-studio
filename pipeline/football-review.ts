import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { EDITION_KEY_PREFIX } from "@/lib/football/constants/edition.constant";
import { footballSlot } from "@/lib/football/edition";
import type { FootballReview } from "@/lib/football/edition-review";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { isFootballStory } from "@/lib/football/football-story";
import { isEditionOverdue } from "./football-edition";
import { dbNowMs } from "./football-edition-sql";

function publishByOf(key: string): Date | null {
  const [date, edition] = key.split(":").slice(2);
  try {
    return footballSlot({ date, edition: edition as FootballEdition }).publishBy;
  } catch (error) {
    console.warn(`⚠ Khoá khung hỏng: ${key}`, error);

    return null;
  }
}

/**
 * Hạn đăng và cảnh báo biên tập của các video bóng đá; video kênh khác không có trong kết quả.
 * Video bóng đá không còn bản ghi khung tính là quá hạn, giống `isFootballEditionExpired`.
 * @param videoIds - video đang hiện
 * @returns bản tin theo mã video
 */
export async function readFootballReviews(videoIds: readonly number[]): Promise<Map<number, FootballReview>> {
  if (videoIds.length === 0) {
    return new Map();
  }

  const ownsChapter = sql`starts_with(${appSettings.key}, ${EDITION_KEY_PREFIX}) and ${appSettings.value}->>'chapterId' = ${chapters.id}::text`;
  const columns = {
    videoId: videos.id, genre: series.genre, channel: series.channel, key: appSettings.key, value: appSettings.value,
    warnings: sql<string[] | null>`${chapters.dossier}->'bulletin'->'warnings'`,
    nowMs: sql<string>`${dbNowMs}`,
  };
  const rows = await db().select(columns).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .leftJoin(appSettings, ownsChapter)
    .where(inArray(videos.id, [...videoIds]));
  const football = rows.filter(isFootballStory);
  const toReview = ({ videoId, key, value, warnings, nowMs: readAt }: (typeof rows)[number]) => {
    const nowMs = Number(readAt);
    const publishBy = key ? publishByOf(key) : null;
    const expired = key ? isEditionOverdue({ key, value, nowMs }) : true;
    const review: FootballReview = { publishBy, expired, warnings: warnings ?? [], nowMs };

    return [videoId, review] as const;
  };

  const entries = football.map(toReview);
  const reviews = new Map(entries);

  return reviews;
}
