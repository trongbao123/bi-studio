import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { worthCaching } from "@/lib/crew/qc-cache";
import type { QcWindowVerdict } from "@/lib/crew/qc-types";
import type { QcWindow } from "@/lib/ai/gemini-video";

/** Nơi lưu kết quả chấm từng cửa sổ — tiêm được để test không đụng DB. */
export type QcVerdictCache = {
  get: (key: string) => Promise<QcWindowVerdict | undefined>;
  put: (key: string, verdict: QcWindowVerdict) => Promise<void>;
};

/** Bản thật: app_settings (sống qua các runner Actions). Không có DB hoặc lỗi DB → như chưa cache, không làm hỏng QC. */
export const dbVerdictCache: QcVerdictCache = {
  async get(key) {
    if (!process.env.DATABASE_URL) return undefined;
    const value = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).then(([row]) => row?.value, () => undefined);
    return value ? (value as QcWindowVerdict) : undefined;
  },
  async put(key, verdict) {
    if (!process.env.DATABASE_URL) return;
    await db().insert(appSettings).values({ key, value: verdict })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: verdict, updatedAt: new Date() } })
      .catch((e) => console.warn(`⚠ Không lưu được ${key} vào DB:`, e instanceof Error ? e.message : e));
  },
};

export type ReviewWindowFn = (window: QcWindow, file: string, context: string) => Promise<QcWindowVerdict>;

/**
 * Bọc `reviewWindow`: cửa sổ đã chấm với cùng khoá thì trả kết quả cũ (vòng sửa chỉ chấm lại cửa sổ đã đổi; chạy lại video
 * không chấm lại từ đầu). Lỗi/hết quota từ `review` ném lên nguyên vẹn nên không bao giờ bị lưu; kết quả không đáng lưu
 * (`worthCaching`) cũng bỏ qua. `context` đã chứa ngưỡng đạt + tiêu chí nên đổi chúng là đổi khoá.
 */
export function cachedReviewer(review: ReviewWindowFn, store: QcVerdictCache, keyOf: (window: QcWindow, context: string) => string | Promise<string>): ReviewWindowFn {
  return async (window, file, context) => {
    const key = await keyOf(window, context);
    const hit = await store.get(key).catch(() => undefined);
    if (hit) {
      console.log(`QC ${window.from}–${window.to}s: dùng kết quả đã chấm (cửa sổ không đổi)`);
      return hit;
    }
    const verdict = await review(window, file, context);
    if (worthCaching(verdict)) await store.put(key, verdict).catch(() => {});
    return verdict;
  };
}
