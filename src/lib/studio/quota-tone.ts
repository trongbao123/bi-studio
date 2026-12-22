import type { LimitRow, LimitWindow } from "@/lib/limits";
import { QUOTA_LOCALE, QUOTA_NEAR_EXHAUSTED_AT, QUOTA_NO_VALUE_TEXT, QUOTA_OUT_AT, QUOTA_SUMMARY_SOURCES } from "./constants/quota-tone.constant";
import { QuotaTone } from "./enums/QuotaTone.enum";

export { QUOTA_NEAR_EXHAUSTED_AT, QuotaTone };

/** Thẻ tóm tắt một nguồn hạn mức. */
export interface QuotaSummaryCard {
  /** Id nguồn. */
  id: string;
  /** Tên thẻ. */
  title: string;
  /** Mức dùng. */
  tone: QuotaTone;
  /** Phần trăm đã dùng cao nhất; null khi nguồn không trả số. */
  percent: number | null;
  /** Số đã dùng trên tổng kèm đơn vị; dấu gạch khi thiếu. */
  amountText: string;
  /** Mốc làm mới (ISO) của cửa sổ đang cao nhất; null khi không biết. */
  resetsAt: string | null;
}

/** Id và tên của một thẻ tóm tắt. */
interface QuotaSummarySource {
  /** Id nguồn. */
  id: string;
  /** Tên thẻ. */
  title: string;
}

/** Một nguồn sắp cạn hoặc đã hết. */
export interface QuotaAlert {
  /** Id nguồn. */
  id: string;
  /** Tên nguồn. */
  name: string;
  /** Phần trăm đã dùng. */
  percent: number;
  /** Sắp cạn hoặc hết. */
  tone: QuotaTone;
}

/**
 * Mức dùng theo phần trăm đã dùng.
 * @param percent - phần trăm đã dùng, null khi thiếu số
 * @returns mức
 */
export function quotaTone(percent: number | null): QuotaTone {
  if (percent === null) {
    return QuotaTone.Unknown;
  }

  if (percent >= QUOTA_OUT_AT) {
    return QuotaTone.Out;
  }

  return percent >= QUOTA_NEAR_EXHAUSTED_AT ? QuotaTone.NearlyOut : QuotaTone.Ok;
}

/**
 * Đã tới mức báo động (sắp cạn hoặc hết)?
 * @param percent - phần trăm đã dùng, null khi thiếu số
 * @returns true từ ngưỡng sắp cạn trở lên
 */
export function isQuotaAlarm(percent: number | null): boolean {
  const tone = quotaTone(percent);

  return tone === QuotaTone.NearlyOut || tone === QuotaTone.Out;
}

/**
 * Cửa sổ dùng nhiều nhất của một hàng (chỉ xét cửa sổ có phần trăm).
 * @param row - hàng hạn mức
 * @returns cửa sổ cao nhất, null khi không cửa sổ nào có số
 */
function busiestWindow(row: LimitRow): LimitWindow | null {
  const measured = row.windows.filter((window) => window.percent !== null);
  const sorted = [...measured].sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));

  return sorted[0] ?? null;
}

/**
 * Chữ "đã dùng / tổng đơn vị" của một cửa sổ.
 * @param window - cửa sổ hạn mức, null khi thiếu
 * @returns chữ hiển thị, dấu gạch khi thiếu số
 */
function amountTextOf(window: LimitWindow | null): string {
  if (window === null) {
    return QUOTA_NO_VALUE_TEXT;
  }

  const { used, total, unit } = window;
  if (used === null || total === null) {
    return QUOTA_NO_VALUE_TEXT;
  }

  const usedText = used.toLocaleString(QUOTA_LOCALE);
  const totalText = total.toLocaleString(QUOTA_LOCALE);

  return `${usedText} / ${totalText} ${unit}`;
}

/**
 * Thẻ tóm tắt của một nguồn.
 * @param source - id và tên thẻ
 * @param rows - hàng hạn mức đã đo
 * @returns thẻ, không số khi hàng thiếu
 */
function summaryCardOf(source: QuotaSummarySource, rows: LimitRow[]): QuotaSummaryCard {
  const row = rows.find((candidate) => candidate.id === source.id);
  const window = row ? busiestWindow(row) : null;
  const percent = window?.percent ?? null;

  return { id: source.id, title: source.title, tone: quotaTone(percent), percent, amountText: amountTextOf(window), resetsAt: window?.resetsAt ?? null };
}

/**
 * Bốn thẻ tóm tắt GPU, vidIQ, vẽ ảnh, Claude từ các hàng hạn mức thật; nguồn thiếu số thì thẻ không có số.
 * @param rows - hàng hạn mức đã đo
 * @returns bốn thẻ theo thứ tự cố định
 */
export function quotaSummaryCards(rows: LimitRow[]): QuotaSummaryCard[] {
  return QUOTA_SUMMARY_SOURCES.map((source) => summaryCardOf(source, rows));
}

/**
 * Cảnh báo của một hàng, tính một lần từ phần trăm cao nhất.
 * @param row - hàng hạn mức
 * @returns cảnh báo, null khi thiếu số
 */
function toAlert(row: LimitRow): QuotaAlert | null {
  const percent = busiestWindow(row)?.percent ?? null;
  if (percent === null) {
    return null;
  }

  return { id: row.id, name: row.name, percent, tone: quotaTone(percent) };
}

/**
 * Cảnh báo có mặt (không null).
 * @param alert - cảnh báo hoặc null
 * @returns true khi có cảnh báo
 */
function isPresent(alert: QuotaAlert | null): alert is QuotaAlert {
  return alert !== null;
}

/**
 * Cảnh báo đã sắp cạn hoặc hết.
 * @param alert - cảnh báo
 * @returns true từ ngưỡng sắp cạn
 */
function isAlarming(alert: QuotaAlert): boolean {
  return isQuotaAlarm(alert.percent);
}

/**
 * Nguồn nằm trong 4 thẻ tóm tắt.
 * @param row - hàng hạn mức
 * @returns true khi là GPU, vidIQ, vẽ ảnh hoặc Claude
 */
function isSummarySource(row: LimitRow): boolean {
  return QUOTA_SUMMARY_SOURCES.some((source) => source.id === row.id);
}

/**
 * Các nguồn chính (4 thẻ) từ ngưỡng sắp cạn trở lên.
 * @param rows - hàng hạn mức đã đo
 * @returns nguồn cần để ý, giữ thứ tự đầu vào
 */
export function nearEmptyAlerts(rows: LimitRow[]): QuotaAlert[] {
  const candidates = rows.filter(isSummarySource).map(toAlert);
  const present = candidates.filter(isPresent);

  return present.filter(isAlarming);
}

/** Id nguồn của GPU Kaggle trong hàng hạn mức. */
const GPU_SOURCE_ID = "kaggle";

/**
 * Số giờ GPU Kaggle còn lại tuần này.
 * @param rows - hàng hạn mức đã đo
 * @returns chữ "N giờ", dấu gạch khi chưa đọc được số
 */
export function gpuHoursLeftText(rows: LimitRow[]): string {
  const row = rows.find((candidate) => candidate.id === GPU_SOURCE_ID);
  const window = row ? busiestWindow(row) : null;
  if (window === null) {
    return QUOTA_NO_VALUE_TEXT;
  }

  const { used, total } = window;
  if (used === null || total === null) {
    return QUOTA_NO_VALUE_TEXT;
  }

  const hoursLeft = Math.max(0, total - used);
  const hoursText = hoursLeft.toLocaleString(QUOTA_LOCALE, { maximumFractionDigits: 1 });

  return `${hoursText} giờ`;
}
