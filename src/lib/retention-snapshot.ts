// Lưu sẵn 2 mốc giữ chân (30 giây, 1 phút) của các video đã đăng gần nhất, chạy trong Vercel Cron
// /api/cron/daily — CÙNG MẪU với vidiq-stats.ts: đọc YouTube Analytics 1 lần/ngày rồi lưu vào app_settings,
// trang Phân tích chỉ đọc snapshot (không gọi retentionCurve theo từng video lúc mở trang).
import { desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { retentionCurve, type RetentionPoint } from "./youtube-analytics";

export const RETENTION_SNAPSHOT_KEY = "yt_retention_snapshot";
/** Đủ cho mục "video đáng chú ý gần đây"; giới hạn số lượt gọi Analytics trong 1 lần chạy cron. */
const SYNCED_VIDEO_COUNT = 30;
const SECONDS_EARLY_RETENTION = 30;
const SECONDS_ONE_MINUTE = 60;

/** % người xem còn lại (0–100) tại mốc giây tuyệt đối, hoặc `null` nếu video ngắn hơn mốc đó hay chưa có điểm đo gần mốc. */
export function watchPercentAt(curve: RetentionPoint[], seconds: number, durationSec: number): number | null {
  if (durationSec <= seconds || !curve.length) return null;
  const target = seconds / durationSec;
  const nearest = curve.reduce((closest, point) => (Math.abs(point.ratio - target) < Math.abs(closest.ratio - target) ? point : closest));
  return Math.round(nearest.watch * 100);
}

export type RetentionSample = { sec30: number | null; sec60: number | null; at: number };
export type RetentionSnapshot = Record<string, RetentionSample>;

export async function readRetentionSnapshot(): Promise<RetentionSnapshot> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, RETENTION_SNAPSHOT_KEY));
  return (row?.value as RetentionSnapshot | undefined) ?? {};
}

async function save(snapshot: RetentionSnapshot) {
  await db().insert(appSettings).values({ key: RETENTION_SNAPSHOT_KEY, value: snapshot }).onConflictDoUpdate({ target: appSettings.key, set: { value: snapshot, updatedAt: new Date() } });
}

/**
 * Đọc giữ chân 30 giây/1 phút cho các video dài đăng gần nhất và lưu vào snapshot. Lỗi từng video (thiếu
 * quyền, chưa có báo cáo) chỉ bỏ qua video đó, không chặn các video còn lại. Không ném lỗi ra ngoài.
 */
export async function syncRetentionSnapshot(): Promise<string> {
  try {
    const recent = await db()
      .select({ id: videos.youtubeVideoId, channel: series.channel, durationSec: videos.durationSec })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(isNotNull(videos.youtubeVideoId))
      .orderBy(desc(videos.id))
      .limit(SYNCED_VIDEO_COUNT);
    const snapshot = await readRetentionSnapshot();
    const at = Date.now();
    let updated = 0;
    for (const video of recent) {
      if (!video.id || !video.durationSec) continue;
      const curve = await retentionCurve(video.channel, video.id).catch(() => null);
      if (!curve?.length) continue;
      snapshot[video.id] = { sec30: watchPercentAt(curve, SECONDS_EARLY_RETENTION, video.durationSec), sec60: watchPercentAt(curve, SECONDS_ONE_MINUTE, video.durationSec), at };
      updated++;
    }
    if (updated) await save(snapshot);
    return `giữ chân: đã cập nhật ${updated}/${recent.length} video`;
  } catch (error) {
    return `giữ chân: lỗi — ${error instanceof Error ? error.message : error}`;
  }
}
