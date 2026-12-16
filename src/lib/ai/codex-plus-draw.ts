import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import {
  CODEX_PLUS_DRAW_COUNT_KEY_PREFIX,
  CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT,
  CODEX_PLUS_DRAW_LIMIT_KEY,
  CODEX_PLUS_DRAW_TIME_ZONE,
} from "@/lib/constants/codex-account.constant";

/** Đếm trong tiến trình khi không có DB (chạy local) — khoá theo ngày VN. */
const localCounts = new Map<string, number>();

/** Ngày theo giờ Việt Nam dạng `YYYY-MM-DD`. */
export function vietnamDay(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: CODEX_PLUS_DRAW_TIME_ZONE });
}

/** Trần ảnh Plus/ngày: bản ghi đè trong app_settings nếu là số nguyên >= 0, không thì mặc định. */
export async function readPlusDrawLimit(): Promise<number> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CODEX_PLUS_DRAW_LIMIT_KEY));
  const override = (row?.value as { limit?: unknown } | null | undefined)?.limit;
  const valid = typeof override === "number" && Number.isInteger(override) && override >= 0;
  const limit = valid ? override : CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT;

  return limit;
}

/** Đặt chỗ 1 ảnh trong DB bằng MỘT câu upsert có điều kiện: đọc-rồi-ghi hai bước sẽ để các lượt vẽ song song cùng vượt trần. */
async function reserveInDb(dayKey: string, limit: number): Promise<boolean> {
  const next = { count: 1 };
  const reserved = await db()
    .insert(appSettings)
    .values({ key: dayKey, value: next })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: sql`jsonb_build_object('count', (${appSettings.value}->>'count')::int + 1)`, updatedAt: new Date() },
      setWhere: sql`(${appSettings.value}->>'count')::int < ${limit}`,
    })
    .returning({ key: appSettings.key });
  const won = reserved.length > 0;

  return won;
}

/** Đặt chỗ trong tiến trình (không DB): cùng luật với bản DB. */
function reserveLocally(dayKey: string, limit: number): boolean {
  const used = localCounts.get(dayKey) ?? 0;
  if (used >= limit) return false;

  localCounts.set(dayKey, used + 1);

  return true;
}

/** Đặt chỗ trong DB theo trần đọc từ app_settings; trần 0 thì từ chối ngay, không ghi DB. */
async function reserveWithinStoredLimit(dayKey: string): Promise<boolean> {
  const limit = await readPlusDrawLimit();
  if (limit <= 0) return false;

  return reserveInDb(dayKey, limit);
}

/**
 * Xin 1 lượt vẽ cho acc Plus trong ngày VN hiện tại. Hết trần, hoặc DB lỗi (không đo được số đã vẽ) → false để
 * người gọi rơi sang AI vẽ kế tiếp thay vì đốt bucket việc chữ của acc Plus.
 */
export async function tryReservePlusDraw(now = new Date()): Promise<boolean> {
  const dayKey = `${CODEX_PLUS_DRAW_COUNT_KEY_PREFIX}${vietnamDay(now)}`;
  if (!process.env.DATABASE_URL) return reserveLocally(dayKey, CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT);

  try {
    return await reserveWithinStoredLimit(dayKey);
  } catch (error) {
    console.warn(`⚠ Không đặt chỗ được lượt vẽ acc Plus (${error instanceof Error ? error.message : error}) — coi như hết trần`);

    return false;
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
 * Hoàn suất đã giữ khi lượt vẽ Plus hỏng vì lý do KHÔNG đốt bucket (token hỏng, mạng, công cụ vẽ thiếu…), để lượt hỏng không ăn trần.
 * Lỗi hoàn suất chỉ ghi log: đếm dư một suất an toàn hơn đếm thiếu.
 */
export async function refundPlusDraw(now = new Date()): Promise<void> {
  const dayKey = `${CODEX_PLUS_DRAW_COUNT_KEY_PREFIX}${vietnamDay(now)}`;
  if (!process.env.DATABASE_URL) {
    localCounts.set(dayKey, Math.max((localCounts.get(dayKey) ?? 0) - 1, 0));

    return;
  }

  try {
    await refundInDb(dayKey);
  } catch (error) {
    console.warn(`⚠ Không hoàn được suất vẽ acc Plus (${error instanceof Error ? error.message : error})`);
  }
}
