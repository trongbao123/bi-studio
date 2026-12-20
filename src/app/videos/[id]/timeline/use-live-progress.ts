"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LIVE_REFRESH_MS, LIVE_SLOW_REFRESH_MS } from "./constants/timeline.constant";

export { LIVE_REFRESH_MS, LIVE_SLOW_REFRESH_MS };

/** Cặp hàm đặt và huỷ bộ hẹn giờ lặp, tách ra để thử không cần đồng hồ thật. */
type IntervalTimers = {
  /** Đặt bộ hẹn lặp mỗi `ms` mili giây. */
  start: (tick: () => void, ms: number) => number;
  /** Huỷ bộ hẹn đã đặt. */
  stop: (timerId: number) => void;
};

/** Đầu vào của `startLiveRefresh`. */
type LiveRefreshInput = {
  /** Video còn đang dựng thì mới làm mới. */
  isLive: boolean;
  /** Hàm làm mới dữ liệu trang. */
  refresh: () => void;
  /** Chu kỳ làm mới, mili giây; mặc định `LIVE_REFRESH_MS`. */
  intervalMs?: number;
  /** Bộ hẹn giờ; mặc định là `setInterval` của trình duyệt. */
  timers?: IntervalTimers;
};

/** Bộ hẹn giờ thật của trình duyệt. */
const BROWSER_TIMERS: IntervalTimers = {
  start: (tick, ms) => window.setInterval(tick, ms),
  stop: (timerId) => window.clearInterval(timerId),
};

/**
 * Bắt đầu làm mới trang đều đặn khi video còn đang dựng.
 *
 * @param input - Cờ đang dựng, hàm làm mới và bộ hẹn giờ.
 * @returns Hàm dừng; không đặt bộ hẹn nào khi `isLive` là `false`.
 */
export function startLiveRefresh(input: LiveRefreshInput): () => void {
  const { isLive, refresh, timers = BROWSER_TIMERS, intervalMs = LIVE_REFRESH_MS } = input;
  if (!isLive) return () => undefined;

  const timerId = timers.start(refresh, intervalMs);

  return () => timers.stop(timerId);
}

/**
 * Tự làm mới dữ liệu server của trang theo chu kỳ đã chọn, dừng khi không còn cần.
 *
 * @param refreshMs - Chu kỳ làm mới (mili giây); null khi video không còn đang dựng.
 */
export function useLiveProgress(refreshMs: number | null): void {
  const router = useRouter();

  const isLive = refreshMs !== null;
  const intervalMs = refreshMs ?? LIVE_REFRESH_MS;

  useEffect(() => startLiveRefresh({ isLive, intervalMs, refresh: () => router.refresh() }), [isLive, intervalMs, router]);
}
