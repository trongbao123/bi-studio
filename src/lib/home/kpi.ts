import { ARROW_DOWN, ARROW_UP, CTR_GOOD_AT, CTR_LOW_BELOW, POINT_SCALE, RETENTION_GOOD_AT, RETENTION_LOW_BELOW } from "./constants/home.constant";
import { DeltaDirection } from "./enums/DeltaDirection.enum";
import { DeltaUnit } from "./enums/DeltaUnit.enum";
import { KpiMetric } from "./enums/KpiMetric.enum";
import { KpiTone } from "./enums/KpiTone.enum";

/** Độ chênh đã định dạng để hiện cạnh số liệu. */
export interface KpiDelta {
  /** Hướng chênh, quyết định màu. */
  direction: DeltaDirection;
  /** Chữ hiện, có mũi tên, dấu và đơn vị. */
  text: string;
}

/** Ngưỡng tốt và thấp của từng số đo. */
const THRESHOLDS: Record<KpiMetric, { good: number; low: number }> = {
  [KpiMetric.Ctr]: { good: CTR_GOOD_AT, low: CTR_LOW_BELOW },
  [KpiMetric.Retention]: { good: RETENTION_GOOD_AT, low: RETENTION_LOW_BELOW },
};

/** Đơn vị in sau số chênh. */
const UNIT_TEXT: Record<DeltaUnit, string> = {
  [DeltaUnit.Percent]: "%",
  [DeltaUnit.Points]: " điểm",
  [DeltaUnit.Count]: "",
};

/** Số chữ số thập phân hiển thị của từng số đo: CTR một chữ số, giữ chân nguyên. */
const SHOWN_SCALE: Record<KpiMetric, number> = { [KpiMetric.Ctr]: 10, [KpiMetric.Retention]: 1 };

/**
 * Giá trị đúng như người dùng thấy sau khi làm tròn, để màu khớp con số.
 * @param metric - CTR hay giữ chân
 * @param measured - giá trị thô
 * @returns giá trị đã làm tròn
 */
function shownValueOf(metric: KpiMetric, measured: number): number {
  const scale = SHOWN_SCALE[metric];

  return Math.round(measured * scale) / scale;
}

/**
 * Màu của một số đo theo ngưỡng.
 * @param metric - CTR hay giữ chân phút 2
 * @param measured - giá trị (%); null khi thiếu số
 * @returns xanh khi đạt, vàng khi thấp, trung tính ở giữa hoặc thiếu số
 */
export function kpiTone(metric: KpiMetric, measured: number | null): KpiTone {
  if (measured === null) {
    return KpiTone.Neutral;
  }

  const { good, low } = THRESHOLDS[metric];
  const shown = shownValueOf(metric, measured);
  if (shown >= good) {
    return KpiTone.Good;
  }

  if (shown < low) {
    return KpiTone.Low;
  }

  return KpiTone.Neutral;
}

/**
 * Hướng của một độ chênh.
 * @param change - độ chênh khác null
 * @returns tăng, giảm hoặc không đổi
 */
function directionOf(change: number): DeltaDirection {
  if (change > 0) {
    return DeltaDirection.Up;
  }

  if (change < 0) {
    return DeltaDirection.Down;
  }

  return DeltaDirection.Flat;
}

/**
 * Số dương in kiểu Việt Nam: dấu phẩy thập phân.
 * @param value - số không âm
 * @returns chữ số
 */
function formatMagnitude(value: number): string {
  return String(value).replace(".", ",");
}

/**
 * Độ chênh để hiện cạnh KPI.
 * @param change - độ chênh so kỳ trước; null khi thiếu mốc so
 * @param unit - đơn vị hiện sau số
 * @returns chữ và hướng; null khi thiếu để ẩn
 */
export function kpiDelta(change: number | null, unit: DeltaUnit): KpiDelta | null {
  if (change === null) {
    return null;
  }

  const direction = directionOf(change);
  const magnitude = formatMagnitude(Math.abs(change));
  const unitText = UNIT_TEXT[unit];
  if (direction === DeltaDirection.Flat) {
    return { direction, text: `${magnitude}${unitText}` };
  }

  const arrow = direction === DeltaDirection.Up ? ARROW_UP : ARROW_DOWN;

  return { direction, text: `${arrow} ${magnitude}${unitText}` };
}

/**
 * Chênh giữa hai số đo phần trăm, làm tròn một chữ số.
 * @param current - kỳ này
 * @param previous - kỳ trước
 * @returns số điểm chênh; null khi thiếu một vế
 */
export function pointChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) {
    return null;
  }

  const difference = current - previous;
  const scaled = Math.round(difference * POINT_SCALE);
  const rounded = scaled / POINT_SCALE;

  return rounded;
}

/**
 * Chênh số đếm so kỳ trước.
 * @param current - kỳ này
 * @param previous - kỳ trước; null hoặc 0 nghĩa là không có mốc để so
 * @returns chênh; null khi không có mốc
 */
export function countChange(current: number, previous: number | null): number | null {
  if (previous === null || previous === 0) {
    return null;
  }

  return current - previous;
}
