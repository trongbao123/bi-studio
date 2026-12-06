// Lưu sẵn tiến độ giờ xem 12 tháng (mốc kiếm tiền) của từng kênh, chạy trong Vercel Cron /api/cron/daily —
// CÙNG MẪU với video-insights-snapshot.ts/vidiq-stats.ts: đọc YouTube Analytics 1 lần/ngày rồi lưu vào
// app_settings, trang chủ chỉ đọc snapshot (không gọi Analytics lúc mở trang — "use cache" mặc định là
// in-memory, không giữ qua request trên Vercel serverless nên KHÔNG dùng được cho dữ liệu cần sống nhiều giờ).
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { channelOptions } from "./channel-filter";
import { MONETIZATION_GOAL_HOURS, monetizationProgress, type MonetizationProgress } from "./monetization";
import { channelWatchMinutes } from "./youtube-analytics";
import { needsReconnect, YoutubeAuthError } from "./youtube";

export const MONETIZATION_SNAPSHOT_KEY = "yt_monetization_snapshot";
const WATCH_HOURS_WINDOW_DAYS = 365;

/** `error` luôn tiếng Việt gọn, KHÔNG lộ chuỗi kỹ thuật gốc (vd "YouTube API 500 …", "Thiếu SECRETS_KEY"). */
export type ChannelMonetization = { progress: MonetizationProgress | null; reconnect: boolean; error: string | null };
export type MonetizationSnapshot = { at: number | null; channels: Record<string, ChannelMonetization> };

/** Đọc tiến độ giờ xem 12 tháng đã đồng bộ sẵn (ghi bởi `syncMonetizationSnapshot` trong cron) — không gọi YouTube. */
export async function readMonetizationSnapshot(): Promise<MonetizationSnapshot> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, MONETIZATION_SNAPSHOT_KEY));
  return (row?.value as MonetizationSnapshot | undefined) ?? { at: null, channels: {} };
}

async function save(snapshot: MonetizationSnapshot) {
  await db().insert(appSettings).values({ key: MONETIZATION_SNAPSHOT_KEY, value: snapshot }).onConflictDoUpdate({ target: appSettings.key, set: { value: snapshot, updatedAt: new Date() } });
}

async function readChannel(channel: string): Promise<ChannelMonetization> {
  try {
    const minutes = await channelWatchMinutes(channel, WATCH_HOURS_WINDOW_DAYS);
    if (minutes === null) {
      const reconnect = await needsReconnect(channel);
      return { progress: null, reconnect, error: reconnect ? "Cần quyền YouTube Analytics — kết nối lại kênh." : "Chưa đọc được giờ xem — thử lại ở lượt đồng bộ sau." };
    }
    return { progress: monetizationProgress(minutes), reconnect: false, error: null };
  } catch (error) {
    const reconnect = error instanceof YoutubeAuthError;
    return { progress: null, reconnect, error: reconnect ? "Cần quyền YouTube Analytics — kết nối lại kênh." : "Chưa đọc được giờ xem — thử lại ở lượt đồng bộ sau." };
  }
}

/** Đọc tiến độ giờ xem 12 tháng của 2 kênh đang chạy và lưu vào snapshot. Lỗi 1 kênh không chặn kênh còn lại. */
export async function syncMonetizationSnapshot(): Promise<string> {
  try {
    const channels = await channelOptions(["lich-su", "chuyen-doi"]);
    const entries = await Promise.all(channels.map(async ({ key }) => [key, await readChannel(key)] as const));
    await save({ at: Date.now(), channels: Object.fromEntries(entries) });
    return `mốc kiếm tiền: đã cập nhật ${channels.length} kênh`;
  } catch (error) {
    return `mốc kiếm tiền: lỗi — ${error instanceof Error ? error.message : error}`;
  }
}

export { MONETIZATION_GOAL_HOURS };
