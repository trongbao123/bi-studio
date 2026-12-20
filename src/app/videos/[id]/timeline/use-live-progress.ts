"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LIVE_REFRESH_MS } from "./constants/timeline.constant";

export { LIVE_REFRESH_MS };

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
  const { isLive, refresh, timers = BROWSER_TIMERS } = input;
  if (!isLive) return () => undefined;

  const timerId = timers.start(refresh, LIVE_REFRESH_MS);

  return () => timers.stop(timerId);
}

/**
 * Tự làm mới dữ liệu server của trang mỗi 5 giây khi video còn đang dựng, dừng khi xong.
 *
 * @param isLive - Video còn đang dựng.
 */
export function useLiveProgress(isLive: boolean): void {
  const router = useRouter();

  useEffect(() => startLiveRefresh({ isLive, refresh: () => router.refresh() }), [isLive, router]);
}
