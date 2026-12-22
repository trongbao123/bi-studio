import { DAYS_PER_WEEK, MS_PER_DAY, VN_OFFSET_HOURS, MS_PER_HOUR } from "./constants/home.constant";

/** Một điểm lịch sử CTR và giữ chân của một nhóm kênh. */
export interface HealthPoint {
  /** Mốc ghi, mili giây. */
  at: number;
  /** CTR trung bình (%); null khi thiếu. */
  ctr: number | null;
  /** Giữ chân phút 2 trung bình (%); null khi thiếu. */
  min2: number | null;
}

/** Lịch sử theo khoá nhóm kênh. */
export type HealthHistory = Record<string, HealthPoint[]>;

/** Số đo của một nhóm kênh ở một thời điểm. */
export interface HealthMeasure {
  /** CTR trung bình (%). */
  ctr: number | null;
  /** Giữ chân phút 2 trung bình (%). */
  min2: number | null;
}

/** Số điểm lịch sử tối đa mỗi khoá. */
export const HEALTH_HISTORY_MAX_POINTS = 60;

/** Khoảng gần nhất (ngày) coi là "7 ngày trước". */
const PREVIOUS_MIN_DAYS = 5;

/** Khoảng xa nhất (ngày) coi là "7 ngày trước". */
const PREVIOUS_MAX_DAYS = 9;

/**
 * Điểm hợp lệ của lịch sử đọc từ DB.
 * @param raw - giá trị chưa tin cậy
 * @returns điểm, hoặc null khi sai dạng
 */
function parsePoint(raw: unknown): HealthPoint | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }

  const entry = raw as Record<string, unknown>;
  const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
  if (!isNumber(entry.at)) {
    return null;
  }

  const ctr = isNumber(entry.ctr) ? entry.ctr : null;
  const min2 = isNumber(entry.min2) ? entry.min2 : null;

  return { at: entry.at, ctr, min2 };
}

/**
 * Số ngày theo giờ VN của một mốc.
 * @param at - mili giây
 * @returns chỉ số ngày VN
 */
function vnDayOf(at: number): number {
  const shiftedMs = at + VN_OFFSET_HOURS * MS_PER_HOUR;

  return Math.floor(shiftedMs / MS_PER_DAY);
}

/**
 * Lịch sử chỉ còn khoá và điểm đúng dạng.
 * @param history - lịch sử đọc từ DB (chưa tin cậy)
 * @returns lịch sử sạch
 */
export function sanitizeHealthHistory(history: HealthHistory): HealthHistory {
  const clean: HealthHistory = {};
  for (const [key, raw] of Object.entries(history)) {
    const points = Array.isArray(raw) ? raw.map(parsePoint).filter((point) => point !== null) : [];
    if (points.length > 0) {
      clean[key] = points;
    }
  }

  return clean;
}

/**
 * Thêm số đo hôm nay vào lịch sử: cùng ngày VN thì ghi đè, giữ tối đa 60 điểm mới nhất; khoá/điểm sai dạng bị bỏ.
 * @param history - lịch sử đọc từ DB (chưa tin cậy)
 * @param measures - số đo mới theo khoá
 * @param nowMs - bây giờ
 * @returns lịch sử mới
 */
export function appendHealthHistory(history: HealthHistory, measures: Record<string, HealthMeasure>, nowMs: number): HealthHistory {
  const next = sanitizeHealthHistory(history);

  const today = vnDayOf(nowMs);
  for (const [key, measure] of Object.entries(measures)) {
    const earlier = (next[key] ?? []).filter((point) => vnDayOf(point.at) !== today);
    const merged = [...earlier, { at: nowMs, ctr: measure.ctr, min2: measure.min2 }];
    next[key] = merged.slice(-HEALTH_HISTORY_MAX_POINTS);
  }

  return next;
}

/**
 * Số đo khoảng 7 ngày trước: điểm gần mốc đó nhất trong 5–9 ngày trước.
 * @param history - lịch sử
 * @param key - khoá nhóm kênh
 * @param nowMs - bây giờ
 * @returns số đo; null khi không có điểm trong khoảng
 */
export function pickPreviousHealth(history: HealthHistory, key: string, nowMs: number): HealthMeasure | null {
  const targetMs = nowMs - DAYS_PER_WEEK * MS_PER_DAY;
  const earliest = nowMs - PREVIOUS_MAX_DAYS * MS_PER_DAY;
  const latest = nowMs - PREVIOUS_MIN_DAYS * MS_PER_DAY;
  const inRange = (history[key] ?? []).filter((point) => point.at >= earliest && point.at <= latest);
  const closest = inRange.sort((left, right) => Math.abs(left.at - targetMs) - Math.abs(right.at - targetMs))[0];
  if (!closest) {
    return null;
  }

  return { ctr: closest.ctr, min2: closest.min2 };
}
