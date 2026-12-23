import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_UNRESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import { EDITION_KEY_PREFIX, EDITION_NOTICE_NAMES } from "@/lib/football/constants/edition.constant";
import { EDITION_OVERDUE_REASON, EDITION_REMINDER_MS, FOOTBALL_OVERDUE_SUFFIX, FOOTBALL_REMINDER_SUFFIX } from "@/lib/football/constants/publication.constant";
import { footballSlot, type FootballSlot } from "@/lib/football/edition";
import type { FootballEditionEntry } from "@/lib/football/edition-record";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { notifyDelivered, WEB_URL } from "@/lib/notify";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { notAwaitingUploadReconcile } from "@/lib/youtube-reconcile";
import { sendFootballNoticeOnce, type FootballNotify } from "./football-edition-notices";

const UNPUBLISHED_UPLOADS = [YOUTUBE_UPLOAD_UNRESERVED_STATUS, YOUTUBE_UPLOAD_FAILED_STATUS] as const;
const APPROVAL_QUEUE_STATUSES = [ChapterVideoStatus.AwaitingApproval, ChapterVideoStatus.Held, ChapterVideoStatus.Ready] as const;
const REMINDER_STATUSES = [ChapterVideoStatus.AwaitingApproval, ChapterVideoStatus.Held] as const;
const VN_CLOCK: Intl.DateTimeFormatOptions = { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

interface DeadlineSweep {
  entries: FootballEditionEntry[];
  nowMs: number;
  notify: FootballNotify;
}

interface Dated {
  key: string;
  videoId: number;
  slot: FootballSlot;
}

function datedEntries(entries: FootballEditionEntry[]): Dated[] {
  const toDated = ({ key, date, edition, record }: FootballEditionEntry) => {
    const slot = footballSlot({ date, edition });

    return { key, videoId: record.videoId, slot };
  };
  const dated = entries.map(toDated);

  return dated.filter((entry): entry is Dated => entry.videoId !== null);
}

const slotName = ({ edition, date }: Pick<FootballSlot, "edition" | "date">) => `${EDITION_NOTICE_NAMES[edition]} ${date}`;

const videoLink = (videoId: number) => `${WEB_URL}/videos/${videoId}`;

function overdueText({ slot, videoId }: { slot: Pick<FootballSlot, "edition" | "date">; videoId: number }): string {
  const name = slotName(slot);
  const link = videoLink(videoId);
  const text = `⌛ Quá hạn đăng ${name}: đã gỡ khỏi hàng duyệt, không đăng tin cũ.\n👉 ${link}`;

  return text;
}

function matching({ entries, rows }: { entries: Dated[]; rows: { id: number }[] }): Dated[] {
  const ids = rows.map((row) => row.id);
  const wanted = new Set(ids);

  return entries.filter((entry) => wanted.has(entry.videoId));
}

const stillUnpublished =and(isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, [...UNPUBLISHED_UPLOADS]), notAwaitingUploadReconcile);

async function retireOverdue({ entries, notify }: { entries: Dated[]; notify: FootballNotify }): Promise<void> {
  if (entries.length === 0) {
    return;
  }

  const videoIds = entries.map((entry) => entry.videoId);
  const exported = sql`${videos.assets}->>'long.mp4' is not null`;
  const queued = and(inArray(videos.id, videoIds), inArray(videos.status, [...APPROVAL_QUEUE_STATUSES]), stillUnpublished, exported);
  await db().update(videos).set({ status: ChapterVideoStatus.Failed, error: EDITION_OVERDUE_REASON, updatedAt: new Date() }).where(queued);
  const retiredCondition = and(inArray(videos.id, videoIds), eq(videos.status, ChapterVideoStatus.Failed), eq(videos.error, EDITION_OVERDUE_REASON));
  const retired = await db().select({ id: videos.id }).from(videos).where(retiredCondition);
  for (const { key, videoId, slot } of matching({ entries, rows: retired })) {
    const text = overdueText({ slot, videoId });
    await sendFootballNoticeOnce({ key: `${key}${FOOTBALL_OVERDUE_SUFFIX}`, text, notify });
  }
}

async function remind({ entries, notify }: { entries: Dated[]; notify: FootballNotify }): Promise<void> {
  if (entries.length === 0) {
    return;
  }

  const videoIds = entries.map((entry) => entry.videoId);
  const waitingCondition = and(inArray(videos.id, videoIds), inArray(videos.status, [...REMINDER_STATUSES]), stillUnpublished);
  const waiting = await db().select({ id: videos.id }).from(videos).where(waitingCondition);
  for (const { key, videoId, slot } of matching({ entries, rows: waiting })) {
    const until = slot.publishBy.toLocaleTimeString("vi-VN", VN_CLOCK);
    const name = slotName(slot);
    const link = videoLink(videoId);
    const text = `⏰ ${name} đang chờ duyệt, còn dưới 1 giờ: hạn đăng ${until} giờ VN.\n👉 ${link}`;
    await sendFootballNoticeOnce({ key: `${key}${FOOTBALL_REMINDER_SUFFIX}`, text, notify });
  }
}

/**
 * Gỡ khỏi hàng duyệt video của khung quá hạn đăng (để không còn nút duyệt nào server luôn từ chối), báo đúng một lần,
 * và nhắc khi còn khoảng một giờ.
 * @param sweep - khung đã lưu, giờ DB và nơi nhận tin
 */
export async function announceFootballDeadlines({ entries, nowMs, notify }: DeadlineSweep): Promise<void> {
  const dated = datedEntries(entries);
  const remainingMs = ({ slot }: Dated) => slot.publishBy.getTime() - nowMs;
  const overdue = dated.filter((entry) => remainingMs(entry) <= 0);
  const closing = dated.filter((entry) => remainingMs(entry) > 0 && remainingMs(entry) <= EDITION_REMINDER_MS);

  await retireOverdue({ entries: overdue, notify });
  await remind({ entries: closing, notify });
}

/**
 * Báo ngay khi một lượt đăng bị từ chối vì quá hạn; dùng chung khoá với tin gỡ nên chủ kênh chỉ nhận một lần.
 * @param target - video bị từ chối, chương của nó và nơi nhận tin
 */
export async function announceFootballOverdue({ chapterId, videoId, notify = notifyDelivered }: { chapterId: number; videoId: number; notify?: FootballNotify }): Promise<void> {
  const id = String(chapterId);
  const rows = await db().execute(sql`select key from app_settings where starts_with(key, ${EDITION_KEY_PREFIX}) and value->>'chapterId' = ${id}`);
  const key = rows[0]?.key;
  if (typeof key !== "string") {
    return;
  }

  const [date, edition] = key.split(":").slice(2);
  const text = overdueText({ slot: { date, edition: edition as FootballEdition }, videoId });
  await sendFootballNoticeOnce({ key: `${key}${FOOTBALL_OVERDUE_SUFFIX}`, text, notify });
}
