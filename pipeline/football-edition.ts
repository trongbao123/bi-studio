import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos, type Video } from "@/db/schema";
import { YOUTUBE_UPLOAD_RESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import { isAwaitingUploadReconcile } from "@/lib/youtube-reconcile";
import { EDITION_CLOSED_STATUSES, EDITION_KEY_PREFIX, EDITION_LEASE_MS, EDITION_MAX_ATTEMPTS, FOOTBALL_COMEDY_ENABLED } from "@/lib/football/constants/edition.constant";
import { footballEditionAt, footballSlot, latestFootballStart, type FootballSlot } from "@/lib/football/edition";
import {
  footballHistory, footballPhaseAttempts, parseFootballEdition, type FootballEditionRecord, type FootballHistory, type FootballVideoState,
} from "@/lib/football/edition-record";
import { FootballClaimRefusal } from "@/lib/football/enums/FootballClaimRefusal.enum";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import type { FootballSlotReason } from "@/lib/football/enums/FootballSlotReason.enum";
import { FOOTBALL_CHANNEL_KEY, isFootballStory } from "@/lib/football/football-story";
import { notifyDelivered } from "@/lib/notify";
import { clearFootballEnabledSince, listFootballEditions, markFootballTick, readFootballSeries } from "./football-edition-ledger";
import { announceFootballNotices, type FootballNotify } from "./football-edition-notices";
import { dbNowMs, footballEditionKey } from "./football-edition-sql";
import { claimFootballEdition, readDatabaseNow, writeFootballEdition, type FootballClaim, type FootballClaimResult } from "./football-edition-store";
import {
  closeExhaustedEditions, expireFootballEditions, failAbandonedRenders, holdExpiredVideos, pruneFootballEditions,
} from "./football-edition-sweep";
import { announceFootballDeadlines } from "./football-edition-deadline";

export type { FootballNotify };

/** Một nhịp chạy của bộ bóng đá; `manual` cho phép chạy tay khi bộ đang tắt tự chạy. */
export interface FootballTick {
  seriesId: number;
  notify?: FootballNotify;
  comedy?: boolean;
  manual?: boolean;
}

/** Khung giữ được, hoặc lý do không có việc. */
export interface FootballTickResult {
  claim: FootballClaim | null;
  refusal: FootballClaimRefusal | null;
  slotReason: FootballSlotReason | null;
}

interface ClaimRound {
  seriesId: number;
  slots: FootballSlot[];
  corruptKeys: ReadonlySet<string>;
}

async function claimSlot({ seriesId, slot, corruptKeys }: { seriesId: number; slot: FootballSlot; corruptKeys: ReadonlySet<string> }): Promise<FootballClaimResult> {
  const key = footballEditionKey({ seriesId, slot });
  if (corruptKeys.has(key)) {
    return { claim: null, refusal: FootballClaimRefusal.CORRUPT };
  }

  return claimFootballEdition({ seriesId, slot });
}

async function claimFirst({ seriesId, slots, corruptKeys }: ClaimRound) {
  let refusal: FootballClaimRefusal | null = null;
  let closedSlot = false;
  for (const slot of slots) {
    const attempt = await claimSlot({ seriesId, slot, corruptKeys });
    closedSlot ||= attempt.refusal === FootballClaimRefusal.EPISODE_GONE;
    if (attempt.claim) {
      return { ...attempt, closedSlot };
    }

    const notable = attempt.refusal === FootballClaimRefusal.NOT_OPEN ? null : attempt.refusal;
    refusal ??= notable;
  }

  return { claim: null, refusal, closedSlot };
}

async function sendRecordNotices({ seriesId, comedy, notify }: { seriesId: number; comedy: boolean; notify: FootballNotify }): Promise<void> {
  const now = await readDatabaseNow();
  const nowMs = now.getTime();
  const stored = await listFootballEditions({ seriesId, nowMs });
  await announceFootballNotices({ seriesId, stored, nowMs, tick: null, comedy, notify });
}

interface Settlement {
  seriesId: number;
  notify: FootballNotify;
  comedy: boolean;
  autopilot: boolean;
}

async function settleEditions({ seriesId, notify, comedy, autopilot }: Settlement) {
  const now = await readDatabaseNow();
  const nowMs = now.getTime();
  const tick = autopilot ? await markFootballTick({ seriesId, nowMs, comedy }) : null;

  await pruneFootballEditions({ seriesId, nowMs });
  await closeExhaustedEditions(seriesId);
  await expireFootballEditions(seriesId);
  await holdExpiredVideos(seriesId);
  await failAbandonedRenders(seriesId);
  const stored = await listFootballEditions({ seriesId, nowMs });
  await announceFootballDeadlines({ entries: stored.entries, nowMs, notify });
  await announceFootballNotices({ seriesId, stored, nowMs, tick, comedy, notify });

  return { now, entries: stored.entries, corruptKeys: stored.corruptKeys };
}

function isStartInTime({ record, slot, nowMs }: { record: FootballEditionRecord | null; slot: FootballSlot; nowMs: number }): boolean {
  const scripted = record?.chapterId != null;
  const latestStart = latestFootballStart({ slot, scripted });

  return nowMs <= latestStart.getTime();
}

/**
 * Khung đã lưu còn làm tiếp được: chưa đóng, còn lượt và còn kịp giờ.
 * @param state - bản ghi, khung và giờ DB
 * @returns false thì không lượt nào sau này dựng tiếp, không cần giữ cache của nó
 */
export function isResumableEdition({ record, slot, nowMs }: { record: FootballEditionRecord; slot: FootballSlot; nowMs: number }): boolean {
  const open = !EDITION_CLOSED_STATUSES.includes(record.status);
  const spare = footballPhaseAttempts(record) < EDITION_MAX_ATTEMPTS;
  const inTime = isStartInTime({ record, slot, nowMs });

  return open && spare && inTime;
}

function isStillClaimable({ record, slot, nowMs }: { record: FootballEditionRecord | null; slot: FootballSlot; nowMs: number }): boolean {
  if (!record) {
    return isStartInTime({ record, slot, nowMs });
  }

  const stopped = record.status === FootballEditionStatus.FAILED || record.heartbeatAtMs <= nowMs - EDITION_LEASE_MS;

  return stopped && isResumableEdition({ record, slot, nowMs });
}

/**
 * Nhịp kiểm việc rẻ: dọn, đóng khung quá hạn, gửi tin còn nợ rồi cho biết có khung nào giữ được không. Không giữ khung.
 * @param tick - bộ, nơi nhận tin và cờ tập hài
 * @returns true khi đáng chạy job dựng
 */
export async function hasFootballWork({ seriesId, notify = notifyDelivered, comedy = FOOTBALL_COMEDY_ENABLED }: FootballTick): Promise<boolean> {
  const owner = await readFootballSeries(seriesId);
  if (owner?.channel !== FOOTBALL_CHANNEL_KEY) {
    return false;
  }

  const { autopilot } = owner;
  if (!autopilot) {
    await clearFootballEnabledSince(seriesId);
  }

  const { now, entries, corruptKeys } = await settleEditions({ seriesId, notify, comedy, autopilot });

  if (!autopilot) {
    return false;
  }

  const nowMs = now.getTime();
  const { resumable } = footballEditionAt({ now, comedy });

  const claimable = (slot: FootballSlot) => {
    const key = footballEditionKey({ seriesId, slot });
    const record = entries.find((entry) => entry.key === key)?.record ?? null;
    const readable = !corruptKeys.has(key);

    return readable && isStillClaimable({ record, slot, nowMs });
  };

  return resumable.some(claimable);
}

const refused = (refusal: FootballClaimRefusal): FootballTickResult => ({ claim: null, refusal, slotReason: null });

/**
 * Mở đầu một nhịp: kiểm bộ, dọn và đóng khung quá hạn, gửi tin còn nợ, rồi giữ khung đang mở. Giờ lấy từ DB. Giữ được
 * một khung là dừng, để không lượt giữ nào nằm chờ mà thiếu nhịp tim.
 * @param tick - bộ, nơi nhận tin, cờ tập hài và cờ chạy tay
 * @returns quyền ghi, hoặc lý do bị từ chối, hoặc lý do không có khung
 */
export async function beginFootballEdition({ seriesId, notify = notifyDelivered, comedy = FOOTBALL_COMEDY_ENABLED, manual = false }: FootballTick): Promise<FootballTickResult> {
  const owner = await readFootballSeries(seriesId);
  if (owner?.channel !== FOOTBALL_CHANNEL_KEY) {
    return refused(FootballClaimRefusal.NOT_FOOTBALL);
  }

  const { autopilot } = owner;
  if (!autopilot) {
    await clearFootballEnabledSince(seriesId);
  }

  if (!autopilot && !manual) {
    return refused(FootballClaimRefusal.AUTOPILOT_OFF);
  }

  const { now, corruptKeys } = await settleEditions({ seriesId, notify, comedy, autopilot });
  const { resumable, reason } = footballEditionAt({ now, comedy });
  const { claim, refusal, closedSlot } = await claimFirst({ seriesId, slots: resumable, corruptKeys });
  if (closedSlot) {
    await sendRecordNotices({ seriesId, comedy, notify });
  }

  const slotReason = claim ? null : reason;

  return { claim, refusal, slotReason };
}

/** Bỏ khung vì thiếu tin và báo chủ kênh đúng một lần. */
export async function skipFootballEdition({ claim, reason, notify = notifyDelivered }: { claim: FootballClaim; reason: string; notify?: FootballNotify }): Promise<void> {
  const { seriesId, slot } = claim;
  const patch = { status: FootballEditionStatus.SKIPPED, reason };
  await writeFootballEdition({ claim, patch, scripted: false });
  const comedy = slot.edition === FootballEdition.COMEDY;
  await sendRecordNotices({ seriesId, comedy, notify });
}

async function readVideoStates(videoIds: number[]): Promise<Map<number, FootballVideoState>> {
  if (videoIds.length === 0) {
    return new Map();
  }

  const dropped = sql<boolean>`coalesce(${videos.meta} ? 'footballDropped', false)`;
  const columns = { id: videos.id, youtubeVideoId: videos.youtubeVideoId, uploadStatus: videos.uploadStatus, uploadError: videos.uploadError, dropped };
  const rows = await db().select(columns).from(videos).where(inArray(videos.id, videoIds));
  const states = rows.map((row) => [row.id, { published: mayBeOnYoutube(row), dropped: row.dropped }] as const);

  return new Map(states);
}

function mayBeOnYoutube({ youtubeVideoId, uploadStatus, uploadError }: Pick<Video, "youtubeVideoId" | "uploadStatus" | "uploadError">): boolean {
  const uploading = uploadStatus === YOUTUBE_UPLOAD_RESERVED_STATUS;

  return youtubeVideoId !== null || uploading || isAwaitingUploadReconcile(uploadError);
}

/**
 * Lịch sử cho khung đang giữ, truyền thẳng vào `collectFootballNews`.
 * @param claim - khung đang làm
 * @returns tin đã dùng, id trận đã đưa và mốc bản gần nhất
 */
export async function readFootballHistory({ seriesId, slot }: Pick<FootballClaim, "seriesId" | "slot">): Promise<FootballHistory> {
  const now = await readDatabaseNow();
  const nowMs = now.getTime();
  const { entries } = await listFootballEditions({ seriesId, nowMs });
  const storedIds = entries.map((entry) => entry.record.videoId);
  const videoIds = storedIds.filter((videoId) => videoId !== null);
  const states = await readVideoStates(videoIds);

  return footballHistory({ entries, slot, nowMs, videos: states });
}

async function belongsToFootball(chapterId: number): Promise<boolean> {
  const rows = await db().execute(sql`select s.genre, s.channel from chapters c join series s on s.id = c.series_id where c.id = ${chapterId}`);
  const [owner] = rows;

  return isFootballStory(owner);
}

/**
 * Bản ghi khung không còn được duyệt hay đăng.
 * @param entry - khoá, giá trị lưu và giờ DB
 * @returns true khi quá hạn hoặc bản ghi hỏng
 */
export function isEditionOverdue({ key, value, nowMs }: { key: string; value: unknown; nowMs: number }): boolean {
  const [date, editionText] = key.split(":").slice(2);
  try {
    const { publishBy } = footballSlot({ date, edition: editionText as FootballEdition });
    const { status } = parseFootballEdition({ key, value });

    return status === FootballEditionStatus.EXPIRED || nowMs >= publishBy.getTime();
  } catch (error) {
    console.warn(`⚠ Bản ghi khung hỏng, coi như quá hạn đăng: ${key}`, error);

    return true;
  }
}

/**
 * Bản tin hoặc tập hài của chương không còn được duyệt hay đăng: quá hạn đăng, hoặc quá hạn dựng mà chưa xong.
 * Chương bóng đá không còn bản ghi khung cũng tính là quá hạn vì không chứng minh được còn mới; chương kênh khác luôn
 * trả false.
 * @param target - video hoặc bất kỳ đối tượng nào mang `chapterId`
 * @returns true thì không được duyệt hay đăng
 */
export async function isFootballEditionExpired({ chapterId }: { chapterId: number }): Promise<boolean> {
  const id = String(chapterId);
  const rows = await db().execute(sql`
    select key, value, ${dbNowMs} as now_ms from app_settings
    where starts_with(key, ${EDITION_KEY_PREFIX}) and value->>'chapterId' = ${id}`);
  const [row] = rows;
  if (!row) {
    return belongsToFootball(chapterId);
  }

  const key = String(row.key);
  const nowMs = Number(row.now_ms);

  return isEditionOverdue({ key, value: row.value, nowMs });
}
