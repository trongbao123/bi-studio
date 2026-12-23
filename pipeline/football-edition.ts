import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { EDITION_KEY_PREFIX, EDITION_NOTICE_NAMES } from "@/lib/football/constants/edition.constant";
import { footballEditionAt } from "@/lib/football/edition";
import { footballHistory, parseFootballEdition, type FootballEditionRecord, type FootballHistory } from "@/lib/football/edition-record";
import type { FootballClaimRefusal } from "@/lib/football/enums/FootballClaimRefusal.enum";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import type { FootballSlotReason } from "@/lib/football/enums/FootballSlotReason.enum";
import { isFootballStory } from "@/lib/football/football-story";
import { escapeHtml, notify as notifyOwner } from "@/lib/notify";
import { dbNowMs } from "./football-edition-sql";
import {
  claimFootballEdition, listFootballEditions, readDatabaseNow, writeFootballEdition, type FootballClaim,
} from "./football-edition-store";
import { closeExhaustedEditions, expireFootballEditions, releaseFootballNotice, takeFootballNotices } from "./football-edition-sweep";

/** Nơi nhận tin báo; trả true khi tin đã tới. */
export type FootballNotify = (text: string) => Promise<boolean>;

/** Một nhịp chạy của bộ bóng đá. */
export interface FootballTick {
  seriesId: number;
  notify?: FootballNotify;
  comedy?: boolean;
}

/** Khung giữ được, hoặc lý do không có việc. */
export interface FootballTickResult {
  claim: FootballClaim | null;
  refusal: FootballClaimRefusal | null;
  slotReason: FootballSlotReason | null;
}

function noticeText({ key, record }: { key: string; record: FootballEditionRecord }): string {
  const [date, edition] = key.split(":").slice(-2);
  const name = EDITION_NOTICE_NAMES[edition as FootballEdition];
  const reason = escapeHtml(record.reason ?? "không rõ");
  const skipped = record.status === FootballEditionStatus.SKIPPED;
  const headline = skipped ? "⚽ Bỏ" : "⚠ Đã hết lượt thử cho";

  return `${headline} ${name} ${date}: ${reason}`;
}

async function deliver({ notify, text }: { notify: FootballNotify; text: string }): Promise<boolean> {
  try {
    return await notify(text);
  } catch (error) {
    console.warn("⚠ Không gửi được tin báo bóng đá", error);

    return false;
  }
}

async function sendFootballNotices({ seriesId, notify }: { seriesId: number; notify: FootballNotify }): Promise<void> {
  const notices = await takeFootballNotices(seriesId);
  for (const row of notices) {
    const key = String(row.key);
    const record = parseFootballEdition({ key, value: row.value });
    const text = noticeText({ key, record });
    const delivered = await deliver({ notify, text });
    if (!delivered) {
      await releaseFootballNotice(key);
    }
  }
}

/**
 * Mở đầu một nhịp: đọc kiểm mọi khung, đóng khung hết lượt và quá hạn, gửi tin còn nợ, rồi giữ khung đang mở.
 * Giờ lấy từ DB. Giữ được một khung là dừng, để không lượt giữ nào nằm chờ mà thiếu nhịp tim.
 * @param tick - bộ, nơi nhận tin và cờ tập hài
 * @returns quyền ghi, hoặc lý do bị từ chối, hoặc lý do không có khung
 */
export async function beginFootballEdition({ seriesId, notify = notifyOwner, comedy }: FootballTick): Promise<FootballTickResult> {
  await listFootballEditions(seriesId);
  await closeExhaustedEditions(seriesId);
  await expireFootballEditions(seriesId);
  await sendFootballNotices({ seriesId, notify });
  const now = await readDatabaseNow();
  const { slots, reason } = footballEditionAt({ now, comedy });
  let refusal: FootballClaimRefusal | null = null;
  for (const slot of slots) {
    const result = await claimFootballEdition({ seriesId, slot });
    if (result.claim) {
      return { claim: result.claim, refusal: null, slotReason: null };
    }

    refusal ??= result.refusal;
  }

  return { claim: null, refusal, slotReason: reason };
}

/** Bỏ khung vì thiếu tin và báo chủ kênh đúng một lần. */
export async function skipFootballEdition({ claim, reason, notify = notifyOwner }: { claim: FootballClaim; reason: string; notify?: FootballNotify }): Promise<void> {
  const patch = { status: FootballEditionStatus.SKIPPED, token: null, reason };
  await writeFootballEdition({ claim, patch, scripted: false });
  await sendFootballNotices({ seriesId: claim.seriesId, notify });
}

/**
 * Lịch sử cho khung đang giữ, truyền thẳng vào `collectFootballNews`.
 * @param claim - khung đang làm
 * @returns tin đã dùng, id trận đã đưa và mốc bản gần nhất
 */
export async function readFootballHistory({ seriesId, slot }: Pick<FootballClaim, "seriesId" | "slot">): Promise<FootballHistory> {
  const entries = await listFootballEditions(seriesId);

  return footballHistory({ entries, slot });
}

async function belongsToFootball(chapterId: number): Promise<boolean> {
  const [owner] = await db()
    .select({ genre: series.genre, channel: series.channel })
    .from(chapters)
    .innerJoin(series, eq(chapters.seriesId, series.id))
    .where(eq(chapters.id, chapterId));

  return isFootballStory(owner);
}

/**
 * Bản tin hoặc tập hài của chương đã quá hạn, dù dựng xong hay chưa. Chương bóng đá không còn bản ghi khung cũng tính
 * là quá hạn vì không chứng minh được còn mới; chương của kênh khác luôn trả false.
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
  const record = parseFootballEdition({ key, value: row.value });
  const overdue = Number(row.now_ms) >= record.expiresAtMs;

  return overdue || record.status === FootballEditionStatus.EXPIRED;
}
