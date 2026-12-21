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
import { runInChapterWriteScope, type ChapterWriteSlot } from "./chapter-write-scope";

export type { ChapterWriteSlot };

/** Chương đã chọn kèm suất đã giữ cho nó. */
export type ChapterWithSlot<T> = T & {
  /** Suất đã giữ cho chương này hôm nay. */
  slot: ChapterWriteSlot;
};

/** Đầu vào giữ suất cho một chương trong một ngày. */
type ReserveInput = {
  /** Khoá đếm của ngày VN. */
  dayKey: string;
  /** Chương cần giữ suất. */
  chapterId: number;
  /** Trần chương/ngày đang áp. */
  limit: number;
};

/** Đầu vào tạo một suất. */
type SlotInput = Pick<ReserveInput, "dayKey" | "chapterId"> & {
  /** True khi lượt giữ này tốn một suất mới. */
  fresh: boolean;
};

/** Số chương đã giữ suất và danh sách id trong một ngày VN. */
type DayState = {
  /** Số suất đã giữ. */
  count: number;
  /** Id các chương đã giữ suất. */
  chapters: number[];
  /** Chương đang có lượt viết thứ hai dùng chung suất — hoàn suất của lượt giữ mới không được gỡ chúng. */
  pinned?: number[];
};

/** Đếm trong tiến trình khi không có DB (chạy local) — khoá theo ngày VN. */
const localDays = new Map<string, DayState>();

/** Khoá đếm của ngày VN chứa `now`. */
function countKeyOf(now: Date): string {
  const day = now.toLocaleDateString("en-CA", { timeZone: CHAPTER_WRITE_TIME_ZONE });

  return `${CHAPTER_WRITE_COUNT_KEY_PREFIX}${day}`;
}

/**
 * Trần chương/ngày. Contract của `{ "limit": n }` trong app_settings: số nguyên >= 0 là trần; số âm coi như 0 (dừng hẳn);
 * thiếu hoặc sai kiểu (chuỗi, số lẻ) thì dùng mặc định.
 */
export async function readChapterWriteLimit(): Promise<number> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CHAPTER_WRITE_LIMIT_KEY));
  const override = (row?.value as { limit?: unknown } | null | undefined)?.limit;
  if (typeof override !== "number" || !Number.isInteger(override)) {
    return MAX_CHAPTER_WRITES_PER_DAY;
  }

  return Math.max(override, 0);
}

/** Đọc trạng thái ngày trong DB; count hỏng → cảnh báo và coi như đã đầy (không đo được thì không đốt token). */
async function readDayInDb(dayKey: string): Promise<DayState> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, dayKey));
  const stored = row?.value as { count?: unknown; chapters?: unknown } | null | undefined;
  const count = Number(stored?.count ?? 0);
  if (!Number.isInteger(count) || count < 0) {
    console.warn(`⚠ Bộ đếm chương hôm nay hỏng (${JSON.stringify(stored?.count)}) — coi như đã đủ suất`);

    return { count: Number.MAX_SAFE_INTEGER, chapters: [] };
  }
  const chapters = Array.isArray(stored?.chapters) ? stored.chapters.filter((id): id is number => typeof id === "number") : [];

  return { count, chapters };
}

/**
 * Giữ suất cho 1 chương bằng MỘT câu upsert có điều kiện (count < trần VÀ chương chưa có trong ngày): đọc-rồi-ghi hai
 * bước sẽ để các tiến trình song song cùng vượt trần.
 */
async function reserveInDb(want: ReserveInput): Promise<boolean> {
  const { dayKey, chapterId, limit } = want;
  const held = sql`coalesce(${appSettings.value}->'chapters', '[]'::jsonb)`;
  const reserved = await db()
    .insert(appSettings)
    .values({ key: dayKey, value: { count: 1, chapters: [chapterId] } })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: sql`${appSettings.value} || jsonb_build_object('count', (${appSettings.value}->>'count')::int + 1, 'chapters', ${held} || to_jsonb(${chapterId}::int))`,
        updatedAt: new Date(),
      },
      setWhere: sql`(${appSettings.value}->>'count')::int < ${limit} and not (${held} @> to_jsonb(${chapterId}::int))`,
    })
    .returning({ key: appSettings.key });
  const won = reserved.length > 0;

  return won;
}

/** Ghim chương đã giữ hôm nay cho lượt dùng chung: nguyên tử với việc kiểm "đã giữ", để hoàn suất của lượt giữ mới không gỡ chương này. */
async function pinHeldInDb(dayKey: string, chapterId: number): Promise<boolean> {
  const held = sql`coalesce(${appSettings.value}->'chapters', '[]'::jsonb)`;
  const pinned = await db()
    .update(appSettings)
    .set({
      value: sql`${appSettings.value} || jsonb_build_object('pinned', coalesce(${appSettings.value}->'pinned', '[]'::jsonb) || to_jsonb(${chapterId}::int))`,
      updatedAt: new Date(),
    })
    .where(sql`${appSettings.key} = ${dayKey} and ${held} @> to_jsonb(${chapterId}::int)`)
    .returning({ key: appSettings.key });
  const found = pinned.length > 0;

  return found;
}

/** Suất mới (tốn 1) hoặc suất "đã giữ hôm nay" (miễn phí). */
function slotFor(want: SlotInput): ChapterWriteSlot {
  return { ...want, aiStarted: false };
}

/** Giữ hoặc dùng chung suất trong DB; thử lại một lần vì chương có thể vừa bị hoàn giữa hai câu. */
async function claimInDb(want: ReserveInput): Promise<ChapterWriteSlot | null> {
  const { dayKey, chapterId } = want;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await reserveInDb(want)) {
      return slotFor({ dayKey, chapterId, fresh: true });
    }
    if (await pinHeldInDb(dayKey, chapterId)) {
      return slotFor({ dayKey, chapterId, fresh: false });
    }
  }

  return null;
}

/** Giữ suất trong tiến trình (không DB): cùng luật với bản DB. */
function reserveLocally(want: ReserveInput): ChapterWriteSlot | null {
  const { dayKey, chapterId, limit } = want;
  const day = localDays.get(dayKey) ?? { count: 0, chapters: [] };
  if (day.chapters.includes(chapterId)) {
    const pinned = [...(day.pinned ?? []), chapterId];
    localDays.set(dayKey, { ...day, pinned });

    return slotFor({ dayKey, chapterId, fresh: false });
  }
  if (day.count >= limit) {
    return null;
  }

  localDays.set(dayKey, { count: day.count + 1, chapters: [...day.chapters, chapterId], pinned: day.pinned });

  return slotFor({ dayKey, chapterId, fresh: true });
}

/** Trạng thái hôm nay + trần; DB lỗi → đầy (không đo được thì coi như hết). */
async function readToday(now: Date): Promise<DayState & { limit: number }> {
  const dayKey = countKeyOf(now);
  if (!process.env.DATABASE_URL) {
    const local = localDays.get(dayKey) ?? { count: 0, chapters: [] };

    return { ...local, limit: MAX_CHAPTER_WRITES_PER_DAY };
  }

  try {
    const limit = await readChapterWriteLimit();
    const day = await readDayInDb(dayKey);

    return { ...day, limit };
  } catch (error) {
    console.warn(`⚠ Không đọc được số chương hôm nay (${error instanceof Error ? error.message : error}) — coi như hết suất`);

    return { count: Number.MAX_SAFE_INTEGER, chapters: [], limit: 0 };
  }
}

/**
 * Số lượt viết chương đã dùng hôm nay (giờ VN) và trần đang áp, để hiển thị.
 * @param now - Thời điểm xác định ngày VN.
 * @returns `readable=false` khi bộ đếm hỏng hoặc DB lỗi.
 */
export async function readChapterWriteUsage(now = new Date()): Promise<{ used: number; limit: number; readable: boolean }> {
  const today = await readToday(now);
  const readable = today.count !== Number.MAX_SAFE_INTEGER;

  const used = readable ? today.count : 0;

  return { used, limit: today.limit, readable };
}

/** Còn suất cho việc chưa gắn chương cụ thể (vd lên dàn ý) không? `heldIds`: chương ứng viên — chương đã giữ hôm nay thì không bị chặn. */
export async function chapterWritesRemain(heldIds: readonly number[] = [], now = new Date()): Promise<boolean> {
  const today = await readToday(now);
  const alreadyHeld = heldIds.some((id) => today.chapters.includes(id));
  const remain = today.count < today.limit || alreadyHeld;
  if (!remain) {
    await logChapterWritesExhausted();
  }

  return remain;
}

/** Như `chapterWritesRemain` cho việc lên dàn ý: chương sẽ được viết kế tiếp trong `list` mà đã giữ suất hôm nay thì không bị chặn. */
export async function chapterWritesRemainFor<T extends { id: number; status: string; factIssues: unknown }>(list: T[]): Promise<boolean> {
  const next = pickChapterToWrite(list);
  const candidates = next ? [next.id] : [];

  return chapterWritesRemain(candidates);
}

/**
 * Giữ suất cho `chapterId` trong ngày VN hiện tại TRƯỚC khi gọi AI. Mỗi chương chỉ tốn 1 suất mỗi ngày; chương đã giữ hôm nay thì
 * viết tiếp miễn phí. Hết trần (hoặc trần 0, hoặc DB lỗi) → null, người gọi ghi log và dừng sạch, không gọi AI.
 */
export async function tryReserveChapterWrite(chapterId: number, now = new Date()): Promise<ChapterWriteSlot | null> {
  const dayKey = countKeyOf(now);
  if (!process.env.DATABASE_URL) {
    return reserveLocally({ dayKey, chapterId, limit: MAX_CHAPTER_WRITES_PER_DAY });
  }

  try {
    const limit = await readChapterWriteLimit();
    if (limit <= 0) {
      return null;
    }

    return await claimInDb({ dayKey, chapterId, limit });
  } catch (error) {
    console.warn(`⚠ Không giữ được suất viết chương (${error instanceof Error ? error.message : error}) — coi như hết suất`);

    return null;
  }
}

/** Hoàn trong DB bằng một câu UPDATE nguyên tử: gỡ id chương khỏi danh sách và giảm đếm, chỉ khi id đang có trong danh sách. */
async function refundInDb(slot: ChapterWriteSlot): Promise<void> {
  const held = sql`coalesce(${appSettings.value}->'chapters', '[]'::jsonb)`;
  const remaining = sql`(select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(${held}) e where e <> to_jsonb(${slot.chapterId}::int))`;
  await db()
    .update(appSettings)
    .set({
      value: sql`${appSettings.value} || jsonb_build_object('count', greatest((${appSettings.value}->>'count')::int - 1, 0), 'chapters', ${remaining})`,
      updatedAt: new Date(),
    })
    .where(sql`${appSettings.key} = ${slot.dayKey} and ${held} @> to_jsonb(${slot.chapterId}::int) and not (coalesce(${appSettings.value}->'pinned', '[]'::jsonb) @> to_jsonb(${slot.chapterId}::int))`);
}

/**
 * Hoàn suất đã giữ (đúng khoá ngày lúc giữ, gỡ id chương) khi chuỗi viết lỗi TRƯỚC lượt gọi AI đầu tiên. Suất "đã giữ hôm nay"
 * (không tốn mới) không hoàn. Lỗi hoàn chỉ ghi log: đếm dư một suất an toàn hơn đếm thiếu.
 */
export async function refundChapterWrite(slot: ChapterWriteSlot): Promise<void> {
  if (!slot.fresh) {
    return;
  }

  if (!process.env.DATABASE_URL) {
    const day = localDays.get(slot.dayKey);
    if (day && !day.pinned?.includes(slot.chapterId)) {
      const count = Math.max(day.count - 1, 0);
      const chapters = day.chapters.filter((id) => id !== slot.chapterId);
      localDays.set(slot.dayKey, { count, chapters, pinned: day.pinned });
    }

    return;
  }

  try {
    await refundInDb(slot);
  } catch (error) {
    console.warn(`⚠ Không hoàn được suất viết chương (${error instanceof Error ? error.message : error})`);
  }
}

/**
 * Chạy một bước viết chương dưới suất đã giữ. Lỗi ném ra TRƯỚC lượt gọi AI đầu tiên (cờ `aiStarted` do điểm gọi AI chung bật)
 * thì hoàn suất; sau khi AI đã chạy thì không hoàn — token đã tốn.
 */
export async function withChapterWriteSlot<T>(slot: ChapterWriteSlot, run: () => Promise<T>): Promise<T> {
  try {
    return await runInChapterWriteScope(slot, run);
  } catch (error) {
    if (!slot.aiStarted) {
      await refundChapterWrite(slot);
    }

    throw error;
  }
}

/** Câu báo chủ kênh khi hết suất chương hôm nay. */
function chapterWriteExhaustedMessage(limit: number): string {
  return `Hôm nay đã đủ ${limit} chương, mai viết tiếp.`;
}

/** Câu báo "hết suất" với trần đang áp (đọc từ app_settings, lỗi thì dùng trần mặc định). */
export async function exhaustedMessage(): Promise<string> {
  const limit = await readChapterWriteLimit().catch(() => MAX_CHAPTER_WRITES_PER_DAY);

  return chapterWriteExhaustedMessage(limit);
}

/** Log chuẩn khi hết suất. */
export async function logChapterWritesExhausted(): Promise<void> {
  console.log(`⏸ ${await exhaustedMessage()} Dừng, không gọi AI.`);
}

/**
 * Chọn đề tài kế tiếp để viết kèm giữ suất cho chương đó (mỗi chương duy nhất mỗi ngày; viết tiếp chương đã giữ hôm nay miễn phí,
 * chương dở từ hôm qua tốn 1 suất hôm nay). Hết suất → undefined (đã log).
 */
export async function pickChapterWithinQuota<T extends { id: number; status: string; factIssues: unknown }>(list: T[]): Promise<ChapterWithSlot<T> | undefined> {
  const next = pickChapterToWrite(list);
  if (!next) {
    return undefined;
  }

  const slot = await tryReserveChapterWrite(next.id);
  if (!slot) {
    await logChapterWritesExhausted();

    return undefined;
  }

  const withSlot = { ...next, slot };

  return withSlot;
}
