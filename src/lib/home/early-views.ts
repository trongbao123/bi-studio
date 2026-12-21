import { ISO_DAY_LENGTH, MS_PER_DAY, MS_PER_HOUR, VN_OFFSET_HOURS } from "./constants/home.constant";

/** Khoảng ngày của lượt xem sớm, dạng yyyy-mm-dd. */
export interface EarlyViewsWindow {
  /** Ngày VN đầu tiên, tức ngày đăng. */
  startDate: string;
  /** Ngày VN thứ hai. */
  endDate: string;
}

/** Số ngày chờ sau ngày đăng để số liệu 2 ngày đầu chốt xong. */
const SETTLE_DAYS = 3;

/**
 * 00:00 giờ VN của ngày chứa thời điểm, mili giây UTC.
 * @param date - thời điểm
 * @returns mili giây UTC của 00:00 VN cùng ngày
 */
function vnDayStartMs(date: Date): number {
  const offsetMs = VN_OFFSET_HOURS * MS_PER_HOUR;
  const shiftedMs = date.getTime() + offsetMs;

  return Math.floor(shiftedMs / MS_PER_DAY) * MS_PER_DAY - offsetMs;
}

/**
 * Chữ ngày VN của một mốc 00:00 VN.
 * @param dayStartMs - mili giây UTC của 00:00 VN
 * @returns yyyy-mm-dd
 */
function vnDateText(dayStartMs: number): string {
  const offsetMs = VN_OFFSET_HOURS * MS_PER_HOUR;
  const shifted = new Date(dayStartMs + offsetMs);

  return shifted.toISOString().slice(0, ISO_DAY_LENGTH);
}

/**
 * Hai ngày lịch đầu theo giờ Việt Nam kể từ ngày đăng.
 * @param publishedAt - giờ đăng
 * @returns ngày bắt đầu và kết thúc
 */
export function earlyViewsWindow(publishedAt: Date): EarlyViewsWindow {
  const startMs = vnDayStartMs(publishedAt);

  const nextDayMs = startMs + MS_PER_DAY;

  return { startDate: vnDateText(startMs), endDate: vnDateText(nextDayMs) };
}

/**
 * Số liệu 2 ngày đầu đã chốt: đã đăng tròn 3 ngày (chừa độ trễ của Analytics).
 * @param publishedAt - giờ đăng
 * @param now - bây giờ
 * @returns true khi đủ hạn đọc
 */
export function isEarlyViewsDue(publishedAt: Date, now: Date): boolean {
  const dueMs = publishedAt.getTime() + SETTLE_DAYS * MS_PER_DAY;

  return now.getTime() >= dueMs;
}
