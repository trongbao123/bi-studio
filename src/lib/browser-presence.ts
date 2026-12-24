import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

/** Khoá `app_settings` giữ mốc Chrome. */
export const BROWSER_SEEN_KEY = "web_browser_seen";

const WRITE_INTERVAL_MS = 60_000;

let lastWriteMs = 0;

/**
 * Ghi mốc Chrome vừa gọi, thưa nhất mỗi 60 giây; lỗi ghi không được làm hỏng lượt giao việc.
 * @param now - bây giờ
 */
export async function touchBrowserSeen(now: Date): Promise<void> {
  const nowMs = now.getTime();
  if (nowMs - lastWriteMs < WRITE_INTERVAL_MS) {
    return;
  }

  lastWriteMs = nowMs;
  const isOldEnough = sql`${appSettings.updatedAt} < ${new Date(nowMs - WRITE_INTERVAL_MS).toISOString()}`;
  try {
    await db().insert(appSettings).values({ key: BROWSER_SEEN_KEY, value: true, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.key, set: { updatedAt: now }, setWhere: isOldEnough });
  } catch (error) {
    console.warn("[browser-presence] không ghi được mốc Chrome:", error);
  }
}

/**
 * @returns lần cuối Chrome gọi Studio; null khi chưa thấy lần nào
 */
export async function readBrowserSeen(): Promise<Date | null> {
  const rows = await db().select({ updatedAt: appSettings.updatedAt }).from(appSettings).where(eq(appSettings.key, BROWSER_SEEN_KEY));

  return rows.at(0)?.updatedAt ?? null;
}
