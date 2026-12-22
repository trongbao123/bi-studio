import { BADGE_MAX, BADGE_OVERFLOW_TEXT } from "./constants/home.constant";

/**
 * Chữ badge số việc ở menu.
 * @param count - số việc cần chủ kênh
 * @returns chữ badge; null khi không có việc hoặc số không hợp lệ
 */
export function badgeText(count: number): string | null {
  const isEmpty = !Number.isFinite(count) || count <= 0;
  if (isEmpty) {
    return null;
  }

  if (count > BADGE_MAX) {
    return BADGE_OVERFLOW_TEXT;
  }

  return String(count);
}
