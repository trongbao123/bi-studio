import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import {
  CHAPTER_WRITE_COUNT_KEY_PREFIX,
  CHAPTER_WRITE_LIMIT_KEY,
  CHAPTER_WRITE_TIME_ZONE,
  MAX_CHAPTER_WRITES_PER_DAY,
} from "@/lib/constants/chapter-write-quota.constant";
import { pickChapterToWrite } from "@/lib/story/history";

/** Suất viết chương đã giữ; `dayKey` là khoá ngày VN lúc giữ để hoàn đúng ngày dù qua nửa đêm. */
export type ChapterWriteSlot = {
  /** Khoá app_settings đếm của ngày VN đã giữ suất. */
  dayKey: string;
};

/** Đếm trong tiến trình khi không có DB (chạy local) — khoá theo ngày VN. */
const localCounts = new Map<string, number>();

/** Khoá đếm của ngày VN chứa `now`. */
function countKeyOf(now: Date): string {
  const day = now.toLocaleDateString("en-CA", { timeZone: CHAPTER_WRITE_TIME_ZONE });

  return `${CHAPTER_WRITE_COUNT_KEY_PREFIX}${day}`;
}

/** Trần lượt viết/ngày: bản ghi đè trong app_settings nếu là số nguyên >= 0, không thì mặc định. */
export async function readChapterWriteLimit(): Promise<number> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CHAPTER_WRITE_LIMIT_KEY));
  const override = (row?.value as { limit?: unknown } | null | undefined)?.limit;
  const valid = typeof override === "number" && Number.isInteger(override) && override >= 0;
  const limit = valid ? override : MAX_CHAPTER_WRITES_PER_DAY;

  return limit;
}

/** Số lượt đã giữ trong ngày theo DB. */
async function readUsedInDb(dayKey: string): Promise<number> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, dayKey));
  const used = Number((row?.value as { count?: unknown } | null | undefined)?.count ?? 0);

  return used;
}

/** Giữ 1 suất bằng MỘT câu upsert có điều kiện: đọc-rồi-ghi hai bước sẽ để các tiến trình song song cùng vượt trần. */
async function reserveInDb(dayKey: string, limit: number): Promise<boolean> {
  const reserved = await db()
    .insert(appSettings)
    .values({ key: dayKey, value: { count: 1 } })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: sql`jsonb_build_object('count', (${appSettings.value}->>'count')::int + 1)`, updatedAt: new Date() },
      setWhere: sql`(${appSettings.value}->>'count')::int < ${limit}`,
    })
    .returning({ key: appSettings.key });
  const won = reserved.length > 0;

  return won;
}

/** Giữ suất trong tiến trình (không DB): cùng luật với bản DB. */
function reserveLocally(dayKey: string, limit: number): boolean {
  const used = localCounts.get(dayKey) ?? 0;
  if (used >= limit) {
    return false;
  }

  localCounts.set(dayKey, used + 1);

  return true;
}

/** Số suất còn lại hôm nay; DB lỗi → 0 (không đo được thì coi như hết, để không đốt token). */
export async function chapterWritesLeft(now = new Date()): Promise<number> {
  const dayKey = countKeyOf(now);
  if (!process.env.DATABASE_URL) {
    return Math.max(MAX_CHAPTER_WRITES_PER_DAY - (localCounts.get(dayKey) ?? 0), 0);
  }

  try {
    const limit = await readChapterWriteLimit();
    const used = await readUsedInDb(dayKey);

    return Math.max(limit - used, 0);
  } catch (error) {
    console.warn(`⚠ Không đọc được số lượt viết chương hôm nay (${error instanceof Error ? error.message : error}) — coi như hết suất`);

    return 0;
  }
}

/** Suất của ngày `dayKey` nếu giữ được, không thì null. */
function slotIf(won: boolean, dayKey: string): ChapterWriteSlot | null {
  if (!won) {
    return null;
  }

  return { dayKey };
}

/**
 * Giữ 1 lượt viết chương trong ngày VN hiện tại TRƯỚC khi gọi AI. Hết trần (hoặc trần 0, hoặc DB lỗi) → null, người gọi
 * ghi log và dừng sạch, không gọi AI.
 */
export async function tryReserveChapterWrite(now = new Date()): Promise<ChapterWriteSlot | null> {
  const dayKey = countKeyOf(now);
  if (!process.env.DATABASE_URL) {
    const won = reserveLocally(dayKey, MAX_CHAPTER_WRITES_PER_DAY);

    return slotIf(won, dayKey);
  }

  try {
    const limit = await readChapterWriteLimit();
    if (limit <= 0) {
      return null;
    }

    const won = await reserveInDb(dayKey, limit);

    return slotIf(won, dayKey);
  } catch (error) {
    console.warn(`⚠ Không giữ được lượt viết chương (${error instanceof Error ? error.message : error}) — coi như hết suất`);

    return null;
  }
}

/** Hoàn 1 suất trong DB: giảm đếm nguyên tử bằng một câu UPDATE, không xuống dưới 0. */
async function refundInDb(dayKey: string): Promise<void> {
  await db()
    .update(appSettings)
    .set({ value: sql`jsonb_build_object('count', greatest((${appSettings.value}->>'count')::int - 1, 0))`, updatedAt: new Date() })
    .where(eq(appSettings.key, dayKey));
}

/**
 * Hoàn suất khi lượt viết dừng TRƯỚC khi gọi AI (lỗi DB, không có dàn ý…). Đã gọi AI thì KHÔNG hoàn — token đã tốn.
 * Lỗi hoàn chỉ ghi log: đếm dư một suất an toàn hơn đếm thiếu.
 */
export async function refundChapterWrite(slot: ChapterWriteSlot): Promise<void> {
  if (!process.env.DATABASE_URL) {
    localCounts.set(slot.dayKey, Math.max((localCounts.get(slot.dayKey) ?? 0) - 1, 0));

    return;
  }

  try {
    await refundInDb(slot.dayKey);
  } catch (error) {
    console.warn(`⚠ Không hoàn được suất viết chương (${error instanceof Error ? error.message : error})`);
  }
}

/** Log chuẩn khi hết suất: nêu trần đang áp (đọc từ app_settings, lỗi thì dùng trần mặc định). */
export async function logChapterWritesExhausted(): Promise<void> {
  const limit = await readChapterWriteLimit().catch(() => MAX_CHAPTER_WRITES_PER_DAY);
  console.log(`⏸ Đã đủ ${limit} lượt viết chương hôm nay — dừng, không gọi AI`);
}

/**
 * Chọn đề tài kế tiếp để viết kèm giữ suất: chương MỚI (chưa có chữ) ăn 1 suất, viết tiếp chương dở thì không đếm lần hai.
 * Hết suất → undefined (đã log), người gọi coi như không có gì để viết.
 */
export async function pickChapterWithinQuota<T extends { status: string; factIssues: unknown; content: string | null }>(list: T[]): Promise<T | undefined> {
  const next = pickChapterToWrite(list);
  if (!next || next.content) {
    return next;
  }

  const slot = await tryReserveChapterWrite();
  if (!slot) {
    await logChapterWritesExhausted();
  }

  return slot ? next : undefined;
}

/** Còn suất hôm nay không (chỉ xem, không giữ); hết thì log. Dùng trước bước tốn AI mà chưa phải là viết chương, như lên dàn ý. */
export async function chapterWritesRemain(): Promise<boolean> {
  const left = await chapterWritesLeft();
  if (left <= 0) {
    await logChapterWritesExhausted();
  }

  return left > 0;
}
