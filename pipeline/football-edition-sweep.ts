import { and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_UNRESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import { EDITION_ABANDONED_REASON, EDITION_OVERDUE_REASON } from "@/lib/football/constants/publication.constant";
import type { FootballEditionEntry } from "@/lib/football/edition-record";
import { notAwaitingUploadReconcile } from "@/lib/youtube-reconcile";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import {
  EDITION_CLOSED_STATUSES, EDITION_EXPIRED_VIDEO_REASON, EDITION_LEASE_MS, EDITION_MAX_ATTEMPTS, EDITION_NOTICE_SEND_LEASE_MS, EDITION_NOTICE_SUFFIX, EDITION_RETENTION_MS,
  EDITION_STALLED_REASON, EDITION_STOPPED_STATUSES,
} from "@/lib/football/constants/edition.constant";
import { footballSlot, vietnamDate } from "@/lib/football/edition";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import { dbNowMs, seriesPrefix, statusList } from "./football-edition-sql";

/** Đóng khung mà lượt cuối của bước đang làm đã im quá lease. */
export async function closeExhaustedEditions(seriesId: number): Promise<void> {
  const patchJson = JSON.stringify({ status: FootballEditionStatus.FAILED, token: null, reason: EDITION_STALLED_REASON });
  const prefix = seriesPrefix(seriesId);
  const stopped = statusList(EDITION_STOPPED_STATUSES);
  const counter = sql`(case when value->>'chapterId' is null then 'writeAttempts' else 'renderAttempts' end)`;
  await db().execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb
    where starts_with(key, ${prefix}) and value->>'status' not in (${stopped})
      and case when jsonb_typeof(value->${counter}) = 'number' then (value->>${counter})::numeric >= ${EDITION_MAX_ATTEMPTS} else false end
      and case when jsonb_typeof(value->'heartbeatAtMs') = 'number' then (value->>'heartbeatAtMs')::numeric <= ${dbNowMs} - ${EDITION_LEASE_MS}::bigint else false end`);
}

/** Đánh dấu expired mọi khung quá hạn dựng mà chưa xong. */
export async function expireFootballEditions(seriesId: number): Promise<void> {
  const patchJson = JSON.stringify({ status: FootballEditionStatus.EXPIRED, token: null });
  const prefix = seriesPrefix(seriesId);
  const closed = statusList(EDITION_CLOSED_STATUSES);
  await db().execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb
    where starts_with(key, ${prefix}) and value->>'status' not in (${closed})
      and case when jsonb_typeof(value->'expiresAtMs') = 'number' then (value->>'expiresAtMs')::numeric <= ${dbNowMs} else false end`);
}

/** Video còn chờ dựng, chưa có file, của khung đã expired thì chuyển held để không nơi nào dựng tiếp. */
export async function holdExpiredVideos(seriesId: number): Promise<void> {
  const prefix = seriesPrefix(seriesId);
  await db().execute(sql`
    update videos set status = ${ChapterVideoStatus.Held}, error = ${EDITION_EXPIRED_VIDEO_REASON}, updated_at = now()
    where status = ${ChapterVideoStatus.Queued} and assets = '{}'::jsonb and id::numeric in (
      select case when jsonb_typeof(value->'videoId') = 'number' then (value->>'videoId')::numeric end from app_settings
      where starts_with(key, ${prefix}) and value->>'status' = ${FootballEditionStatus.EXPIRED})`);
}

const UNPUBLISHED_UPLOADS = [YOUTUBE_UPLOAD_UNRESERVED_STATUS, YOUTUBE_UPLOAD_FAILED_STATUS] as const;
const APPROVAL_QUEUE_STATUSES = [ChapterVideoStatus.AwaitingApproval, ChapterVideoStatus.Held, ChapterVideoStatus.Ready] as const;

/** Video đang dựng của khung đã đóng (quá hạn, hoặc hết lượt vì job chết) không còn job nào làm tiếp. */
export async function failAbandonedRenders(seriesId: number): Promise<void> {
  const prefix = seriesPrefix(seriesId);
  await db().execute(sql`
    update videos set status = ${ChapterVideoStatus.Failed}, error = ${EDITION_ABANDONED_REASON}, updated_at = now()
    where status = ${ChapterVideoStatus.Rendering} and id::numeric in (
      select case when jsonb_typeof(value->'videoId') = 'number' then (value->>'videoId')::numeric end from app_settings
      where starts_with(key, ${prefix}) and (value->>'status' = ${FootballEditionStatus.EXPIRED}
        or (value->>'status' = ${FootballEditionStatus.FAILED} and value->>'token' is null)))`);
}

/**
 * Gỡ khỏi hàng duyệt video của các khung đã quá hạn đăng, để không còn nút duyệt nào server luôn từ chối.
 * @param query - các khung đã lưu và giờ DB
 */
export async function retireOverdueFootballVideos({ entries, nowMs }: { entries: FootballEditionEntry[]; nowMs: number }): Promise<void> {
  const overdue = entries.filter(({ date, edition }) => footballSlot({ date, edition }).publishBy.getTime() <= nowMs);
  const storedIds = overdue.map(({ record }) => record.videoId);
  const videoIds = storedIds.filter((videoId) => videoId !== null);
  if (videoIds.length === 0) {
    return;
  }

  const retired = and(
    inArray(videos.id, videoIds), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, [...UNPUBLISHED_UPLOADS]),
    inArray(videos.status, [...APPROVAL_QUEUE_STATUSES]), notAwaitingUploadReconcile, sql`${videos.assets}->>'long.mp4' is not null`,
  );
  await db().update(videos).set({ status: ChapterVideoStatus.Failed, error: EDITION_OVERDUE_REASON, updatedAt: new Date() }).where(retired);
}

/** Dọn khoá khung và khoá tin báo cũ của đúng một bộ. */
export async function pruneFootballEditions({ seriesId, nowMs }: { seriesId: number; nowMs: number }): Promise<void> {
  const prefix = seriesPrefix(seriesId);
  const cutoffMs = nowMs - EDITION_RETENTION_MS;
  const cutoff = vietnamDate(cutoffMs);
  const oldest = `${prefix}${cutoff}`;
  await db().execute(sql`delete from app_settings where starts_with(key, ${prefix}) and key collate "C" < ${oldest}`);
}

/**
 * Giành quyền gửi tin của một khung bằng một câu upsert: chưa gửi và không ai đang gửi còn hạn.
 * @param key - khoá khung
 * @returns true thì nơi này phải gửi
 */
export async function takeFootballNotice(key: string): Promise<boolean> {
  const noticeKey = `${key}${EDITION_NOTICE_SUFFIX}`;
  const rows = await db().execute(sql`
    insert into app_settings (key, value, updated_at)
    values (${noticeKey}, jsonb_build_object('sendingUntilMs', ${dbNowMs} + ${EDITION_NOTICE_SEND_LEASE_MS}::bigint), now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
    where app_settings.value->>'sentAtMs' is null and coalesce((app_settings.value->>'sendingUntilMs')::bigint, 0) <= ${dbNowMs}
    returning key`);

  return rows.length > 0;
}

/** Ghi kết quả gửi: tới nơi thì không gửi nữa, hỏng thì nhịp sau gửi lại. */
export async function settleFootballNotice({ key, delivered }: { key: string; delivered: boolean }): Promise<void> {
  const noticeKey = `${key}${EDITION_NOTICE_SUFFIX}`;
  const state = delivered ? sql`jsonb_build_object('sentAtMs', ${dbNowMs})` : sql`'{}'::jsonb`;
  await db().execute(sql`update app_settings set updated_at = now(), value = ${state} where key = ${noticeKey}`);
}
