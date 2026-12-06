/** Ngưỡng Chương trình đối tác YouTube hiện hành (giờ xem công khai/12 tháng). YouTube có thể nâng lên 8.000 giờ — đổi hằng này khi có thông báo chính thức. */
export const MONETIZATION_GOAL_HOURS = 4_000;
const MINUTES_PER_HOUR = 60;
const PERCENT_SCALE = 100;

export type MonetizationProgress = { hours: number; goalHours: number; percent: number; reached: boolean };

/**
 * Tính thuần từ số phút xem 12 tháng — tách khỏi gọi API để test không cần mạng/DB. Số phút này PHẢI đã lọc
 * khỏi Shorts (xem `channelWatchMinutes`, lọc `creatorContentType`) — Shorts không tính vào mốc giờ xem YPP.
 */
export function monetizationProgress(minutesWatched: number): MonetizationProgress {
  const hours = minutesWatched / MINUTES_PER_HOUR;
  const percent = Math.min(PERCENT_SCALE, (hours / MONETIZATION_GOAL_HOURS) * PERCENT_SCALE);
  return { hours, goalHours: MONETIZATION_GOAL_HOURS, percent, reached: hours >= MONETIZATION_GOAL_HOURS };
}
