import { cacheLife } from "next/cache";
import { channelWatchMinutes } from "./youtube-analytics";
import { needsReconnect } from "./youtube";

/** Ngưỡng Chương trình đối tác YouTube hiện hành (giờ xem công khai/12 tháng). YouTube có thể nâng lên 8.000 giờ — đổi hằng này khi có thông báo chính thức. */
export const MONETIZATION_GOAL_HOURS = 4_000;
const DAYS_PER_YEAR = 365;
const MINUTES_PER_HOUR = 60;
const PERCENT_SCALE = 100;

export type MonetizationProgress = { hours: number; goalHours: number; percent: number; reached: boolean };

/** Tính thuần từ số phút xem 12 tháng — tách khỏi gọi API để test không cần mạng/DB. */
export function monetizationProgress(minutesWatched: number): MonetizationProgress {
  const hours = minutesWatched / MINUTES_PER_HOUR;
  const percent = Math.min(PERCENT_SCALE, (hours / MONETIZATION_GOAL_HOURS) * PERCENT_SCALE);
  return { hours, goalHours: MONETIZATION_GOAL_HOURS, percent, reached: hours >= MONETIZATION_GOAL_HOURS };
}

export type MonetizationReadResult = { progress: MonetizationProgress | null; reconnect: boolean; error: string | null };

/**
 * Tiến độ giờ xem 12 tháng của 1 kênh — 1 lượt gọi YouTube Analytics cấp kênh (không lặp theo video),
 * cache 6 giờ (đổi chậm) để mở trang không phải chờ API ngoài. Lỗi/thiếu quyền → báo trạng thái rõ, không ném.
 */
export async function cachedMonetizationProgress(channel: string): Promise<MonetizationReadResult> {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 6 * 3600, expire: 86_400 });
  try {
    const minutes = await channelWatchMinutes(channel, DAYS_PER_YEAR);
    if (minutes === null) return { progress: null, reconnect: await needsReconnect(channel), error: "Cần quyền YouTube Analytics." };
    return { progress: monetizationProgress(minutes), reconnect: false, error: null };
  } catch (error) {
    return { progress: null, reconnect: false, error: error instanceof Error ? error.message : "Chưa đọc được giờ xem." };
  }
}
