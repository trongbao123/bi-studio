import type { RetentionPoint } from "./youtube-analytics";

/** Đổi tỉ lệ người xem (0–1) sang phần trăm nguyên. */
const PERCENT_SCALE = 100;

/** Thứ tự tăng dần theo ratio. */
function byRatio(first: RetentionPoint, second: RetentionPoint): number {
  return first.ratio - second.ratio;
}

/** `watch` tại `targetRatio` nội suy giữa điểm liền trước `upperIndex` và điểm đó; `null` khi mốc nằm trước điểm đầu hoặc điểm trái có ratio 0. */
function interpolatedBelow(sorted: readonly RetentionPoint[], upperIndex: number, targetRatio: number): number | null {
  if (upperIndex === 0) return null;

  const lower = sorted[upperIndex - 1];
  if (lower.ratio <= 0) return null;

  return interpolateWatch(lower, sorted[upperIndex], targetRatio);
}

/** Nội suy `watch` tại `targetRatio` nằm giữa `lower` và `upper`. */
function interpolateWatch(lower: RetentionPoint, upper: RetentionPoint, targetRatio: number): number {
  const position = (targetRatio - lower.ratio) / (upper.ratio - lower.ratio);

  return lower.watch + (upper.watch - lower.watch) * position;
}

/**
 * % người xem còn lại (0–100) tại mốc giây tuyệt đối, nội suy tuyến tính giữa hai điểm đo kề mốc.
 *
 * @remarks Trả `null` khi video không dài hơn mốc, đường cong rỗng hoặc mốc nằm ngoài dải đo (không ngoại suy, không lấy điểm gần nhất).
 * @see https://developers.google.com/youtube/analytics/dimensions#elapsedVideoTimeRatio
 */
export function retentionPercentAt(curve: readonly RetentionPoint[], seconds: number, durationSec: number): number | null {
  if (durationSec <= seconds || !curve.length) return null;

  const targetRatio = seconds / durationSec;
  const sorted = [...curve].sort(byRatio);
  const upperIndex = sorted.findIndex((point) => point.ratio >= targetRatio);
  if (upperIndex < 0) return null;

  const upper = sorted[upperIndex];
  const watch = upper.ratio === targetRatio ? upper.watch : interpolatedBelow(sorted, upperIndex, targetRatio);

  return watch === null ? null : Math.round(watch * PERCENT_SCALE);
}
