// Đường cong giữ chân (100 điểm/video) YouTube chỉ trả khi hỏi — lưu lại mỗi ngày trong app_settings để trang
// Phân tích vẽ được biểu đồ mà không phải gọi Analytics lúc mở trang. Khoá theo id YouTube (không theo bản ghi
// `videos`) vì một video YouTube có thể có nhiều bản ghi `videos`.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import type { RetentionPoint } from "./youtube-analytics";

const RETENTION_KEY_PREFIX = "yt_retention";

/** Đường cong + thời lượng đã dùng để quy ratio ra phút; `at` là epoch ms lúc đọc từ YouTube. */
export type RetentionRecord = { curve: RetentionPoint[]; durationSec: number; at: number };

type DurationRow = { id: string | null; durationSec: number | null };

/** Khoá `app_settings` của đường cong giữ chân: `yt_retention:<kênh>:<id YouTube>`. */
export function retentionKey(channel: string, youtubeId: string): string {
  return `${RETENTION_KEY_PREFIX}:${channel}:${youtubeId}`;
}

/**
 * Thời lượng (giây) của video YouTube, lấy từ bản ghi `videos` CÓ số: các bản ghi cũ của cùng video có thể
 * còn `duration_sec` null nên không được lấy bản ghi đầu tiên một cách mù quáng. Không có bản nào có số thì `null`.
 */
export function durationForYoutubeId(rows: readonly DurationRow[], youtubeId: string): number | null {
  const known = rows.flatMap((row) => (row.id === youtubeId && row.durationSec ? [row.durationSec] : []));
  return known.length ? Math.max(...known) : null;
}

/** Ghi (hoặc thay) đường cong của một video YouTube; gọi lại cùng khoá thì ghi đè bản cũ. */
export async function saveRetentionCurve(channel: string, youtubeId: string, record: RetentionRecord): Promise<void> {
  const key = retentionKey(channel, youtubeId);
  await db().insert(appSettings).values({ key, value: record }).onConflictDoUpdate({ target: appSettings.key, set: { value: record, updatedAt: new Date() } });
}

function isRetentionRecord(value: unknown): value is RetentionRecord {
  if (typeof value !== "object" || value === null) return false;
  const { curve, durationSec } = value as Partial<RetentionRecord>;
  return Array.isArray(curve) && curve.length > 0 && typeof durationSec === "number" && durationSec > 0;
}

/** Đường cong đã lưu của video, hoặc `null` khi chưa lưu hay bản ghi sai hình (dữ liệu cũ/ghi tay). */
export async function readRetentionCurve(channel: string, youtubeId: string): Promise<RetentionRecord | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, retentionKey(channel, youtubeId)));
  return isRetentionRecord(row?.value) ? row.value : null;
}
