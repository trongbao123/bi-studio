import type { SparkPoint } from "./sparkline";

/** Lượt xem theo ngày của một kênh; null/undefined khi chưa có số. */
export type ChannelDaily = SparkPoint[] | null | undefined;

/**
 * Cộng lượt xem theo ngày của nhiều kênh.
 * @param dailies - lượt xem theo ngày của từng kênh
 * @returns lượt xem gộp, ngày tăng dần; null khi không có kênh nào hoặc thiếu số của một kênh
 */
export function mergeDailyViews(dailies: ChannelDaily[]): SparkPoint[] | null {
  const available = dailies.filter((daily): daily is SparkPoint[] => Array.isArray(daily));
  const isIncomplete = available.length === 0 || available.length !== dailies.length;
  if (isIncomplete) {
    return null;
  }

  const totals = new Map<string, number>();
  for (const point of available.flat()) {
    totals.set(point.day, (totals.get(point.day) ?? 0) + point.views);
  }

  const days = [...totals.keys()].sort();

  return days.map((day) => ({ day, views: totals.get(day) ?? 0 }));
}

/**
 * Tổng lượt xem các ngày.
 * @param daily - lượt xem theo ngày
 * @returns tổng; null khi chưa có ngày nào
 */
export function sumDailyViews(daily: ChannelDaily): number | null {
  if (!daily || daily.length === 0) {
    return null;
  }

  return daily.reduce((sum, point) => sum + point.views, 0);
}
