import { QUOTA_LOCALE, QUOTA_RESET_FORMAT } from "./constants/quota-tone.constant";

/**
 * Cặp loại-giá trị của một phần ngày giờ.
 * @param part - phần ngày giờ
 * @returns cặp [loại, giá trị]
 */
function partEntry(part: Intl.DateTimeFormatPart): [string, string] {
  return [part.type, part.value];
}

/**
 * Giờ và ngày đặt lại theo giờ Việt Nam, luôn dạng "07:00 27/12".
 * @param resetDate - mốc đặt lại
 * @returns chữ hiển thị
 */
export function resetClockText(resetDate: Date): string {
  const parts = new Intl.DateTimeFormat(QUOTA_LOCALE, QUOTA_RESET_FORMAT).formatToParts(resetDate);
  const entries = parts.map(partEntry);
  const fields: Record<string, string> = Object.fromEntries(entries);
  const { hour, minute, day, month } = fields;
  const clockText = `${hour}:${minute} ${day}/${month}`;

  return clockText;
}
