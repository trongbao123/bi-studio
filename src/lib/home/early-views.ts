import { ISO_DAY_LENGTH, MS_PER_DAY } from "./constants/home.constant";

/** Khoảng ngày của lượt xem sớm, dạng yyyy-mm-dd. */
export interface EarlyViewsWindow {
  /** Ngày Pacific đầu tiên, tức ngày đăng. */
  startDate: string;
  /** Ngày Pacific thứ hai. */
  endDate: string;
}

/** Số ngày chờ sau ngày đăng để số liệu 2 ngày đầu chốt xong. */
const SETTLE_DAYS = 3;

/** Kiểu in tháng/ngày hai chữ số. */
const TWO_DIGIT = "2-digit" as const;

/** Múi giờ ngày của YouTube Analytics. */
const ANALYTICS_TIME_ZONE = "America/Los_Angeles";

/**
 * Ngày lịch Pacific của một thời điểm, dạng yyyy-mm-dd (Analytics gom số liệu theo ngày Pacific).
 * @param date - thời điểm
 * @returns chữ ngày
 */
function pacificDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ANALYTICS_TIME_ZONE, year: "numeric", month: TWO_DIGIT, day: TWO_DIGIT }).format(date);

  return parts;
}

/**
 * Ngày kế tiếp của một chữ ngày yyyy-mm-dd.
 * @param day - ngày
 * @returns ngày sau
 */
function nextDay(day: string): string {
  const nextMs = Date.parse(`${day}T00:00:00Z`) + MS_PER_DAY;

  return new Date(nextMs).toISOString().slice(0, ISO_DAY_LENGTH);
}

/**
 * Hai ngày lịch đầu theo giờ Pacific (múi giờ của Analytics) kể từ ngày đăng.
 * @param publishedAt - giờ đăng
 * @returns ngày bắt đầu và kết thúc
 */
export function earlyViewsWindow(publishedAt: Date): EarlyViewsWindow {
  const startDate = pacificDate(publishedAt);

  return { startDate, endDate: nextDay(startDate) };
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
