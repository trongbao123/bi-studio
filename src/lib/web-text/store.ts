import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { claimSettingLease } from "@/lib/app-settings-lease";
import { LIFE_GENRE } from "@/lib/story/life";
import { LifeElderRewriteState } from "@/lib/story/enums/LifeElderRewriteState.enum";
import {
  WEB_TEXT_JOBS_KEY, WEB_TEXT_LEASE_MS, WEB_TEXT_LEASE_PREFIX, WEB_TEXT_METADATA_JOB, WEB_TEXT_RECORD_PREFIX,
} from "./constants/web-text.constant";
import type { WebTextRecord, WebTextStore } from "./web-text.types";

/** Trạng thái video đang xếp hàng. */
const QUEUED_STATUS = "queued" as const;

/**
 * @param videoId - video
 * @returns khoá bản ghi việc
 */
function recordKey(videoId: number): string {
  return `${WEB_TEXT_RECORD_PREFIX}${videoId}`;
}

/**
 * @param videoId - video
 * @returns khoá giữ chỗ
 */
function leaseKey(videoId: number): string {
  return `${WEB_TEXT_LEASE_PREFIX}${videoId}`;
}

/** Việc chữ trên bảng `app_settings`, không cần bảng mới. */
export const databaseWebTextStore: WebTextStore = {
  async isEnabled() {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, WEB_TEXT_JOBS_KEY));
    const jobs = row?.value;

    return Array.isArray(jobs) && jobs.includes(WEB_TEXT_METADATA_JOB);
  },

  async listCandidates(videoIds) {
    if (videoIds?.length === 0) {
      return [];
    }

    const inScope = videoIds ? inArray(videos.id, videoIds) : undefined;

    return db().select({
      videoId: videos.id, status: videos.status, youtubeVideoId: videos.youtubeVideoId, durationSec: videos.durationSec, meta: videos.meta,
      chapterId: chapters.id, chapterTitle: chapters.title, elderProfile: chapters.elderProfile,
      content: sql<string>`case when ${videos.meta}->>'elderRewriteState' = ${LifeElderRewriteState.Approved} then ${chapters.content} else '' end`,
      contentDigest: sql<string>`md5(${chapters.content})`, hasStory: sql<boolean>`${chapters.content} ~ '[^[:space:]]'`,
      chapterUpdatedAt: chapters.updatedAt, channel: series.channel, genre: series.genre, episodeChapters: series.episodeChapters,
    }).from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(eq(videos.status, QUEUED_STATUS), eq(series.genre, LIFE_GENRE), isNull(videos.youtubeVideoId), inScope));
  },

  async listRecords(videoIds) {
    if (videoIds.length === 0) {
      return [];
    }

    const keys = videoIds.map(recordKey);
    const rows = await db().select({ value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, keys));

    return rows.map((row) => row.value as WebTextRecord);
  },

  async loadStories(videoIds) {
    const rows = await db().select({ videoId: videos.id, content: chapters.content }).from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(inArray(videos.id, videoIds));

    const stories = rows.map((row) => [row.videoId, row.content] as const);

    return new Map(stories);
  },

  async findRecord(videoId) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, recordKey(videoId)));
    if (!row) {
      return null;
    }

    return row.value as WebTextRecord;
  },

  async insertRecord(record) {
    await db().insert(appSettings).values({ key: recordKey(record.videoId), value: record }).onConflictDoNothing();
  },

  async replaceRecord(record, expectedRevision) {
    const isUnchanged = sql`(${appSettings.value}->>'revision')::int = ${expectedRevision}`;
    const updated = await db().update(appSettings).set({ value: record, updatedAt: new Date() })
      .where(and(eq(appSettings.key, recordKey(record.videoId)), isUnchanged)).returning({ key: appSettings.key });

    return updated.length > 0;
  },

  async deleteRecord(videoId) {
    await db().delete(appSettings).where(eq(appSettings.key, recordKey(videoId)));
    await db().delete(appSettings).where(eq(appSettings.key, leaseKey(videoId)));
  },

  async claimLease(videoId, now) {
    const claimed = await claimSettingLease({ key: leaseKey(videoId), leaseMs: WEB_TEXT_LEASE_MS, now });

    return claimed;
  },

  async refreshLease(videoId, now) {
    const claimStamp = { claimedAt: now.toISOString() };
    await db().insert(appSettings).values({ key: leaseKey(videoId), value: claimStamp, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: claimStamp, updatedAt: now } });
  },

  async releaseLease(videoId) {
    await db().delete(appSettings).where(eq(appSettings.key, leaseKey(videoId)));
  },
};
