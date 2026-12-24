import { and, count, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { CLI_STATUS_KEY, loadCliStatus } from "@/lib/ai/cli-status";
import { IMAGE_ROUTING_KEY } from "@/lib/ai/routing";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { BROWSER_SEEN_KEY, readBrowserSeen } from "@/lib/browser-presence";
import { withoutRunningLegacyEdit } from "@/lib/crew/manual-edit-lease";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import { isHistoryStory } from "@/lib/story/history";
import { LIFE_GENRE } from "@/lib/story/life";
import { WEB_WRITE_CHAPTER_STATUS, WEB_WRITE_LOG_KEY } from "@/lib/story/constants/web-writer.constant";
import { lifeWritesOnWeb } from "@/lib/story/web-writer";
import { readWebWriteLog } from "@/lib/story/web-writer-log";
import { WEB_ARTIST_ITEM_PREFIX } from "@/lib/web-artist/constants/web-artist.constant";
import { isWebArtistPrimary } from "@/lib/web-artist/routing";
import type { WebArtistItem } from "@/lib/web-artist/web-artist.types";
import { WEB_TEXT_RECORD_PREFIX } from "@/lib/web-text/constants/web-text.constant";
import { databaseWebTextStore } from "@/lib/web-text/store";
import type { WebTextRecord } from "@/lib/web-text/web-text.types";
import {
  FACT_VIDEO_LIMIT, FEED_WINDOW_DAYS, HOURS_PER_DAY, MINUTES_PER_HOUR, MS_PER_MINUTE, STATUS_AWAITING_APPROVAL, STATUS_FAILED, STATUS_HELD,
  STATUS_QUEUED, STATUS_RENDERING, UPLOAD_FAILED, UPLOAD_UPLOADING,
} from "./constants/monitor.constant";
import type { MonitorFacts, MonitorVideo } from "./monitor.types";
import { artByVideo, type SettingRow, textByVideo, withoutStaleArtWait } from "./web-work";

const WATCHED_SETTING_KEYS = [BROWSER_SEEN_KEY, CLI_STATUS_KEY, IMAGE_ROUTING_KEY, WEB_WRITE_LOG_KEY];

const UNFINISHED_STATUSES = [STATUS_QUEUED, STATUS_RENDERING, STATUS_FAILED, STATUS_HELD, STATUS_AWAITING_APPROVAL];

async function readSettings<Value>(prefix: string): Promise<SettingRow<Value>[]> {
  const rows = await db().select({ value: appSettings.value, updatedAt: appSettings.updatedAt }).from(appSettings)
    .where(sql`starts_with(${appSettings.key}, ${prefix})`);

  return rows.map((row) => ({ value: row.value as Value, updatedAt: row.updatedAt }));
}

async function readVideos(now: Date) {
  const windowMs = FEED_WINDOW_DAYS * HOURS_PER_DAY * MINUTES_PER_HOUR * MS_PER_MINUTE;
  const feedSince = new Date(now.getTime() - windowMs);
  const isUnfinished = or(inArray(videos.status, UNFINISHED_STATUSES), inArray(videos.uploadStatus, [UPLOAD_UPLOADING, UPLOAD_FAILED]));

  return db().select({
    id: videos.id, chapterNumber: chapters.number, chapterTitle: chapters.title, channel: series.channel, isAutopilot: series.autopilot,
    publishTitle: sql<string | null>`${videos.meta}->>'title'`,
    isLatest: sql<boolean>`not exists (select 1 from ${videos} newer where newer.chapter_id = ${videos.chapterId} and newer.id > ${videos.id}
      and (newer.meta->'shortClip' is null) = (${videos.meta}->'shortClip' is null))`,
    status: videos.status, uploadStatus: videos.uploadStatus, error: videos.error, uploadError: videos.uploadError,
    hasYoutube: sql<boolean>`${videos.youtubeVideoId} is not null or ${videos.youtubeShortId} is not null`,
    hasExport: sql<boolean>`${videos.assets} ? 'long.mp4'`,
    publishAt: videos.publishAt, updatedAt: videos.updatedAt, progress: videos.progress,
    genre: series.genre,
    isHandHeld: sql<boolean>`${videos.meta}->'manualEditLease' is not null or ${videos.meta}->'compilation' is not null
      or coalesce(${videos.meta}->>'historyFinishPending' = 'true', false) or not (${withoutRunningLegacyEdit()})`,
  }).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(or(isUnfinished, gte(videos.updatedAt, feedSince)))
    .orderBy(sql`case when ${isUnfinished} then 0 else 1 end`, desc(videos.updatedAt))
    .limit(FACT_VIDEO_LIMIT);
}

async function countWriteQueue(): Promise<number> {
  if (!lifeWritesOnWeb()) {
    return 0;
  }

  const rows = await db().select({ total: count() }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(series.genre, LIFE_GENRE), eq(chapters.status, WEB_WRITE_CHAPTER_STATUS), ne(chapters.outline, "")));

  return rows.at(0)?.total ?? 0;
}

/**
 * @param now - bây giờ
 * @returns dữ liệu của một lượt đọc trang
 */
export async function loadMonitorFacts(now: Date): Promise<MonitorFacts> {
  const [rows, artRows, textRows, browserSeenAt, isPaused, writeQueue, writeLog, cli, isWebPrimary, isWebTextOn] = await Promise.all([
    readVideos(now), readSettings<WebArtistItem>(WEB_ARTIST_ITEM_PREFIX), readSettings<WebTextRecord>(WEB_TEXT_RECORD_PREFIX),
    readBrowserSeen(), studioAiPaused(), countWriteQueue(), readWebWriteLog(), loadCliStatus(),
    isWebArtistPrimary(), databaseWebTextStore.isEnabled(),
  ]);
  const liveArtRows = isWebPrimary ? artRows : [];
  const liveTextRows = isWebTextOn ? textRows : [];
  const art = artByVideo(liveArtRows);
  const text = textByVideo(liveTextRows);
  const toMonitorVideo = ({ isAutopilot, chapterTitle, publishTitle, isHandHeld, genre, ...row }: (typeof rows)[number]): MonitorVideo => {
    const isFootball = row.channel === FOOTBALL_CHANNEL_KEY;
    const isHeartbeatFree = isHandHeld || isFootball || isHistoryStory({ genre });
    const error = withoutStaleArtWait({ error: row.error, isWebPrimary });

    return {
      ...row, title: publishTitle ?? chapterTitle, isSeriesRunning: isAutopilot || isFootball, isHeartbeatFree, error,
      webArt: art.get(row.id) ?? null, webText: text.get(row.id) ?? null,
    };
  };
  const monitored = rows.map(toMonitorVideo);

  return { videos: monitored, browserSeenAt, isPaused, writeQueue, writeLog, cli };
}

/**
 * Dấu hiệu rẻ để biết trang có cần đọc lại không: lần ghi cuối của video và các khoá cài đặt trang này đọc, kèm phút hiện tại vì chờ lâu cũng đổi nội dung.
 * @param now - bây giờ
 * @returns dấu hiệu so sánh được
 */
export async function loadMonitorRevision(now: Date) {
  const isWebWork = or(sql`starts_with(${appSettings.key}, ${WEB_ARTIST_ITEM_PREFIX})`, sql`starts_with(${appSettings.key}, ${WEB_TEXT_RECORD_PREFIX})`);
  const isWatched = or(inArray(appSettings.key, WATCHED_SETTING_KEYS), isWebWork);
  const [videoRows, settingRows] = await Promise.all([
    db().select({ changedAt: sql<string | null>`max(${videos.updatedAt})::text`, total: count() }).from(videos),
    db().select({ changedAt: sql<string | null>`max(${appSettings.updatedAt})::text`, total: count() }).from(appSettings).where(isWatched),
  ]);
  const minute = Math.floor(now.getTime() / MS_PER_MINUTE);
  const videoMark = videoRows.at(0);
  const settingMark = settingRows.at(0);

  return { videoMark, settingMark, minute };
}
