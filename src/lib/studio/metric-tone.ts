import { MetricTone } from "./enums/MetricTone.enum";
import { NO_VALUE_TEXT, PERCENT_FORMAT } from "./constants/metric-tone.constant";

/** CTR (%) từ mức này là tốt. */
export const CTR_GOOD = 4;

/** CTR (%) dưới mức này là thấp. */
export const CTR_LOW = 3;

/** Giữ chân (%) từ mức này là tốt. */
export const RETENTION_GOOD = 45;

/** Giữ chân (%) dưới mức này là thấp. */
export const RETENTION_LOW = 35;

/**
 * Phân loại một số liệu theo hai ngưỡng.
 * @param percent - số liệu, null khi chưa có
 * @param good - từ mức này là tốt
 * @param low - dưới mức này là thấp
 * @returns mức của số liệu
 */
function toneOf(percent: number | null, good: number, low: number): MetricTone {
  if (percent === null) {
    return MetricTone.None;
  }

  if (percent >= good) {
    return MetricTone.Good;
  }

  return percent < low ? MetricTone.Low : MetricTone.Mid;
}

/**
 * Mức của CTR.
 * @param value - CTR (%) hoặc null
 * @returns mức
 */
export function ctrTone(value: number | null): MetricTone {
  return toneOf(value, CTR_GOOD, CTR_LOW);
}

/**
 * Mức của tỉ lệ giữ chân.
 * @param value - giữ chân (%) hoặc null
 * @returns mức
 */
export function retentionTone(value: number | null): MetricTone {
  return toneOf(value, RETENTION_GOOD, RETENTION_LOW);
}

/**
 * Chữ phần trăm một chữ số thập phân kiểu Việt.
 * @param percent - số liệu (%), null khi chưa có
 * @returns chữ hiển thị, dấu gạch khi chưa có số
 */
export function percentText(percent: number | null): string {
  if (percent === null) {
    return NO_VALUE_TEXT;
  }

  const formatted = PERCENT_FORMAT.format(percent);

  return `${formatted}%`;
}
