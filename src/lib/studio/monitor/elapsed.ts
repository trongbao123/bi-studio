import { BROWSER_ABSENT_MINUTES, MS_PER_MINUTE } from "./constants/monitor.constant";

/**
 * Số phút trọn từ một mốc tới bây giờ, không âm.
 * @param span - mốc và bây giờ
 * @returns số phút
 */
export function minutesSince({ since, now }: { since: Date; now: Date }): number {
  const elapsedMs = now.getTime() - since.getTime();

  return Math.max(0, Math.floor(elapsedMs / MS_PER_MINUTE));
}

/**
 * Chrome có đang vắng không.
 * @param presence - lần hỏi việc cuối và bây giờ
 * @returns true khi chưa thấy lần nào hoặc đã quá ngưỡng
 */
export function isBrowserAbsent({ browserSeenAt, now }: { browserSeenAt: Date | null; now: Date }): boolean {
  if (!browserSeenAt) {
    return true;
  }

  return minutesSince({ since: browserSeenAt, now }) > BROWSER_ABSENT_MINUTES;
}
