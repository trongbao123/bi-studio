/** Định dạng số liệu cho trang Đội AI / Theo dõi AI: thiếu số thì "—", không bao giờ về 0. */

/** Chữ hiện khi không có số. */
export const MISSING = "—";

import { DeltaDirection } from "./enums/DeltaDirection.enum";

export { DeltaDirection };

/** Locale hiển thị số. */
const VI_LOCALE = "vi-VN";

/** Kiểu hiển thị số hai chữ số. */
const TWO_DIGIT = "2-digit";

/** Múi giờ hiển thị giờ phút. */
const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Mili giây trong một giây. */
const MS_PER_SECOND = 1000;

/** Giây trong một phút. */
const SECONDS_PER_MINUTE = 60;

/** Phút trong một giờ. */
const MINUTES_PER_HOUR = 60;

/** Một nghìn token. */
const THOUSAND = 1000;

/** Một triệu token. */
const MILLION = 1_000_000;

/** Hệ số đổi tỉ lệ sang phần trăm. */
const PERCENT_SCALE = 100;

/** Số một chữ số thập phân. */
const ONE_DECIMAL = new Intl.NumberFormat(VI_LOCALE, { maximumFractionDigits: 1 });

/** Số hai chữ số thập phân. */
const TWO_DECIMALS = new Intl.NumberFormat(VI_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Số nguyên có dấu phân cách nghìn. */
const INTEGER = new Intl.NumberFormat(VI_LOCALE, { maximumFractionDigits: 0 });

/**
 * Chữ thời gian theo đơn vị phù hợp.
 * @param seconds - số giây
 * @param minutes - số phút tương ứng
 * @returns chuỗi kèm đơn vị giây, phút hoặc giờ
 */
function durationText(seconds: number, minutes: number): string {
  const hours = minutes / MINUTES_PER_HOUR;
  const secondsText = `${ONE_DECIMAL.format(seconds)} giây`;
  const minutesText = `${ONE_DECIMAL.format(minutes)} phút`;
  const hoursText = `${ONE_DECIMAL.format(hours)} giờ`;

  if (seconds < SECONDS_PER_MINUTE) return secondsText;

  return minutes < MINUTES_PER_HOUR ? minutesText : hoursText;
}

/**
 * Số token rút gọn theo K hoặc M.
 * @param tokens - số token
 * @returns chuỗi rút gọn
 */
function scaledTokens(tokens: number): string {
  const millions = `${TWO_DECIMALS.format(tokens / MILLION)}M`;
  const thousands = `${INTEGER.format(tokens / THOUSAND)}K`;

  if (tokens >= MILLION) return millions;

  return tokens >= THOUSAND ? thousands : INTEGER.format(tokens);
}

/**
 * Thời gian dạng "30,8 giây", "6,8 phút", "1,2 giờ".
 * @param ms - mili giây, null khi không có
 * @returns chuỗi hiển thị
 */
export function formatDurationMs(ms: number | null): string {
  if (ms === null) return MISSING;

  const seconds = ms / MS_PER_SECOND;
  const minutes = seconds / SECONDS_PER_MINUTE;
  const text = durationText(seconds, minutes);

  return text;
}

/**
 * Tỉ lệ dạng "96,7%".
 * @param ratio - tỉ lệ 0–1, null khi không có
 * @returns chuỗi hiển thị
 */
export function formatPercent(ratio: number | null): string {
  if (ratio === null) return MISSING;

  const text = `${ONE_DECIMAL.format(ratio * PERCENT_SCALE)}%`;

  return text;
}

/**
 * Số token dạng "4,59M", "993K", "850".
 * @param tokens - số token, null khi không nguồn nào trả
 * @returns chuỗi hiển thị
 */
export function formatTokenCount(tokens: number | null): string {
  if (tokens === null) return MISSING;

  const scaled = scaledTokens(tokens);

  return scaled;
}

/**
 * Tiền quy đổi dạng "$1,96".
 * @param usd - số USD, null khi không có giá
 * @returns chuỗi hiển thị
 */
export function formatUsd(usd: number | null): string {
  if (usd === null) return MISSING;

  const text = `$${TWO_DECIMALS.format(usd)}`;

  return text;
}

/**
 * Số nguyên có dấu phân cách nghìn.
 * @param value - số cần hiển thị
 * @returns chuỗi hiển thị
 */
export function formatCount(value: number): string {
  return INTEGER.format(value);
}

/**
 * Thay đổi so với kỳ trước dạng "+8,5%".
 * @param change - tỉ lệ đổi (0,085 = +8,5%), null khi không so được
 * @returns chữ và hướng, hoặc null để không hiện
 */
export function formatDelta(change: number | null): { text: string; direction: DeltaDirection } | null {
  if (change === null) return null;

  if (change === 0) {
    const flat = { text: "0%", direction: DeltaDirection.Flat };

    return flat;
  }

  const magnitude = ONE_DECIMAL.format(Math.abs(change) * PERCENT_SCALE);
  const rising = change > 0;
  const text = `${rising ? "+" : "−"}${magnitude}%`;

  const direction = rising ? DeltaDirection.Up : DeltaDirection.Down;

  return { text, direction };
}

/**
 * Giờ phút theo giờ Việt Nam.
 * @param at - thời điểm
 * @returns chuỗi dạng "21:48"
 */
export function formatClock(at: Date): string {
  return at.toLocaleTimeString(VI_LOCALE, { timeZone: VN_TIME_ZONE, hour: TWO_DIGIT, minute: TWO_DIGIT, hour12: false });
}

/**
 * Ngày giờ ngắn dạng "21/12 21:48" theo giờ Việt Nam.
 * @param at - thời điểm
 * @returns chuỗi hiển thị
 */
export function formatDateTime(at: Date): string {
  const date = at.toLocaleDateString(VI_LOCALE, { timeZone: VN_TIME_ZONE, day: TWO_DIGIT, month: TWO_DIGIT });

  const text = `${date} ${formatClock(at)}`;

  return text;
}
