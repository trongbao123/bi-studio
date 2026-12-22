import { DATE_PART_WIDTH, MISSING_TEXT, MS_PER_HOUR, VN_OFFSET_HOURS } from "./constants/home.constant";

/** Ngôn ngữ in số kiểu Việt Nam. */
const NUMBER_LOCALE = "vi-VN";

/**
 * Số nguyên kiểu Việt Nam có dấu chấm ngăn nhóm.
 * @param value - số; null khi thiếu
 * @returns chữ số, hoặc dấu gạch khi thiếu
 */
export function formatInt(value: number | null): string {
  if (value === null) {
    return MISSING_TEXT;
  }

  return Math.round(value).toLocaleString(NUMBER_LOCALE);
}

/**
 * Phần trăm một chữ số thập phân kiểu Việt Nam.
 * @param percent - số phần trăm; null khi thiếu
 * @returns chữ như "3,8%", hoặc dấu gạch khi thiếu
 */
export function formatPercentOneDecimal(percent: number | null): string {
  if (percent === null) {
    return MISSING_TEXT;
  }

  const fixed = percent.toFixed(1);
  const text = `${fixed.replace(".", ",")}%`;

  return text;
}

/**
 * Phần trăm làm tròn nguyên.
 * @param percent - số phần trăm; null khi thiếu
 * @returns chữ như "43%", hoặc dấu gạch khi thiếu
 */
export function formatPercentInt(percent: number | null): string {
  if (percent === null) {
    return MISSING_TEXT;
  }

  const rounded = Math.round(percent);

  return `${rounded}%`;
}

/**
 * Ngày/tháng theo giờ Việt Nam.
 * @param date - thời điểm; null khi chưa có
 * @returns chữ như "19/12", hoặc dấu gạch khi thiếu
 */
export function formatDayMonth(date: Date | null): string {
  if (date === null) {
    return MISSING_TEXT;
  }

  const offsetMs = VN_OFFSET_HOURS * MS_PER_HOUR;
  const shiftedMs = date.getTime() + offsetMs;
  const shifted = new Date(shiftedMs);
  const day = String(shifted.getUTCDate()).padStart(DATE_PART_WIDTH, "0");
  const month = String(shifted.getUTCMonth() + 1).padStart(DATE_PART_WIDTH, "0");

  return `${day}/${month}`;
}
