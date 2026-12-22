/** Số liệu Theo dõi AI từ nhật ký lượt gọi — thuần, không đụng DB. */
import { AiCallOutcome, AiErrorCause, type CallLogRow } from "./call-log";
import { AiSourceId } from "./enums/AiSourceId.enum";
import type { JobUsageSummary } from "./job-usage";
import { TraceRange } from "./enums/TraceRange.enum";

export { AiSourceId, TraceRange };

/** Một lượt gọi trong nhật ký. */
export type TraceCall = CallLogRow;

/** Mili giây trong một giờ. */
const MS_PER_HOUR = 3_600_000;
/** Số giờ trong một ngày. */
const HOURS_PER_DAY = 24;
/** Độ lệch múi giờ Việt Nam so với UTC (giờ). */
const VN_OFFSET_HOURS = 7;
/** Số ngày của từng cửa sổ. */
const WINDOW_DAYS: Record<TraceRange, number> = { [TraceRange.Day]: 1, [TraceRange.Week]: 7, [TraceRange.Month]: 30 };
/** Thứ hạng phân vị cho P95. */
const P95_RANK = 0.95;

/** Số dòng lỗi tối đa trả cho bảng "Lỗi gần đây". */
export const ERROR_ROWS_LIMIT = 50;

/** Nguồn chưa có đường nào ghi nhật ký lượt gọi (extension web chạy ngoài router). */
const UNLOGGED_SOURCES: readonly AiSourceId[] = [AiSourceId.GeminiWeb, AiSourceId.ChatGptWeb];

/** Nhà cung cấp ghi trong nhật ký → nguồn hiển thị. */
const SOURCE_BY_PROVIDER: Record<string, AiSourceId> = {
  "claude-cli": AiSourceId.Claude,
  "codex-cli": AiSourceId.Codex,
  "gemini-cli": AiSourceId.Antigravity,
  "gemini-web": AiSourceId.GeminiWeb,
  web: AiSourceId.ChatGptWeb,
  "chatgpt-web": AiSourceId.ChatGptWeb,
  kaggle: AiSourceId.Gpu,
  local: AiSourceId.Local,
};

/** Model do `recordGpuUsage` ghi cho giờ chạy Kaggle GPU (provider `local`). */
const KAGGLE_GPU_MODEL = "kaggle-gpu";

/**
 * Nguồn hiển thị của một lượt gọi; giờ Kaggle GPU ghi dưới provider `local` nên xét thêm model; lạ thì thuộc `Api`.
 * @param provider - nhà cung cấp ghi trong nhật ký
 * @param model - model ghi trong nhật ký
 * @returns nguồn hiển thị
 */
export function traceSourceOf(provider: string, model = ""): AiSourceId {
  if (model === KAGGLE_GPU_MODEL) return AiSourceId.Gpu;

  return SOURCE_BY_PROVIDER[provider] ?? AiSourceId.Api;
}

/**
 * P95 theo nearest-rank; rỗng thì null.
 * @param values - các giá trị đo
 * @returns giá trị P95 hoặc null
 */
export function p95(values: readonly number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(P95_RANK * sorted.length);

  return sorted[rank - 1];
}

/**
 * Trung bình cộng.
 * @param values - các giá trị đo
 * @returns trung bình, hoặc null khi rỗng
 */
function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;

  const total = values.reduce((sum, value) => sum + value, 0);

  return total / values.length;
}

/** Một cột biểu đồ theo thời gian. */
export type TraceBucket = {
  /** Nhãn trục hoành. */
  label: string;
  /** Số lượt thành công. */
  ok: number;
  /** Số lượt lỗi (gồm hết lượt). */
  failed: number;
  /** Độ trễ TB (ms); null khi không có lượt. */
  avgMs: number | null;
};

/**
 * Số giờ (theo giờ VN) tính từ epoch của một thời điểm.
 * @param at - thời điểm
 * @returns chỉ số giờ
 */
function vnHourIndex(at: Date): number {
  const vnMs = at.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;

  return Math.floor(vnMs / MS_PER_HOUR);
}

/**
 * Số có ít nhất hai chữ số.
 * @param value - số cần đệm
 * @returns chuỗi đã đệm số 0
 */
function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Nhãn giờ trong ngày của một chỉ số giờ.
 * @param hourIndex - chỉ số giờ theo giờ VN
 * @returns nhãn dạng "21h"
 */
function hourLabel(hourIndex: number): string {
  const hourOfDay = hourIndex % HOURS_PER_DAY;

  return `${hourOfDay}h`;
}

/**
 * Nhãn ngày của một chỉ số ngày.
 * @param dayIndex - số ngày (giờ VN) từ epoch
 * @returns nhãn dạng "22/12"
 */
function dayLabel(dayIndex: number): string {
  const dayStartMs = dayIndex * HOURS_PER_DAY * MS_PER_HOUR;
  const date = new Date(dayStartMs);
  const day = pad2(date.getUTCDate());
  const month = pad2(date.getUTCMonth() + 1);

  return `${day}/${month}`;
}

/**
 * Chia lượt gọi theo giờ (24h) hoặc ngày giờ Việt Nam (7/30 ngày); bucket mới nhất ở cuối, lượt ngoài cửa sổ bị bỏ.
 * @param calls - lượt gọi trong nhật ký
 * @param range - cửa sổ thời gian
 * @param now - mốc "bây giờ"
 * @returns các cột biểu đồ từ cũ đến mới
 */
export function bucketCalls(calls: readonly TraceCall[], range: TraceRange, now = new Date()): TraceBucket[] {
  const hourly = range === TraceRange.Day;
  const size = WINDOW_DAYS[range] * (hourly ? HOURS_PER_DAY : 1);
  const indexOf = (at: Date): number => {
    const hourIndex = vnHourIndex(at);

    return hourly ? hourIndex : Math.floor(hourIndex / HOURS_PER_DAY);
  };
  const last = indexOf(now);
  const slots = Array.from({ length: size }, () => ({ ok: 0, failed: 0, durations: [] as number[] }));

  for (const call of calls) {
    const slot = slots[size - 1 - (last - indexOf(call.at))];
    if (!slot) continue;

    if (call.outcome === AiCallOutcome.Ok) slot.ok += 1;
    else slot.failed += 1;
    slot.durations.push(call.durationMs);
  }

  const toBucket = (slot: (typeof slots)[number], position: number): TraceBucket => {
    const index = last - (size - 1 - position);
    const label = hourly ? hourLabel(index) : dayLabel(index);
    const avgMs = average(slot.durations);

    return { label, ok: slot.ok, failed: slot.failed, avgMs };
  };

  return slots.map(toBucket);
}

/** Thống kê một nguồn trong cửa sổ. */
export type SourceStat = {
  /** Nguồn. */
  id: AiSourceId;
  /** Số lượt gọi. */
  calls: number;
  /** Tỉ lệ thành công (0–1); null khi không có lượt. */
  okRate: number | null;
  /** Độ trễ TB (ms). */
  avgMs: number | null;
  /** Tỉ trọng trong tổng lượt gọi (0–1). */
  share: number;
  /** Nguồn này có đường ghi nhật ký lượt gọi; false thì số 0 lượt là "chưa ghi", không phải "không có". */
  logged: boolean;
};

/**
 * Gom theo nguồn (đủ mọi nguồn, kể cả 0 lượt); `share` là tỉ trọng trong tổng lượt gọi.
 * @param calls - lượt gọi trong nhật ký
 * @returns thống kê từng nguồn
 */
export function sourceStats(calls: readonly TraceCall[]): SourceStat[] {
  const toStat = (id: AiSourceId): SourceStat => {
    const own = calls.filter((call) => traceSourceOf(call.provider, call.model) === id);
    const okCount = own.filter((call) => call.outcome === AiCallOutcome.Ok).length;
    const durations = own.map((call) => call.durationMs);
    const okRate = own.length === 0 ? null : okCount / own.length;
    const share = calls.length === 0 ? 0 : own.length / calls.length;
    const avgMs = average(durations);

    return { id, calls: own.length, okRate, avgMs, share, logged: !UNLOGGED_SOURCES.includes(id) };
  };

  return Object.values(AiSourceId).map(toStat);
}

/** Số lỗi theo từng nguyên nhân và tổng. */
export type ErrorCounts = Record<"all" | AiErrorCause, number>;

/**
 * Dòng lỗi (lượt có kết quả khác `Ok`), mới nhất trước, lọc theo nguyên nhân nếu có; `counts` đếm trên toàn bộ lỗi.
 * @param calls - lượt gọi trong nhật ký
 * @param cause - nguyên nhân cần lọc, null = tất cả
 * @returns tối đa `ERROR_ROWS_LIMIT` dòng và số lỗi theo nguyên nhân
 */
export function errorRows(calls: readonly TraceCall[], cause: AiErrorCause | null): { rows: TraceCall[]; counts: ErrorCounts } {
  const failed = calls.filter((call) => call.outcome !== AiCallOutcome.Ok);
  const counts = { all: failed.length } as ErrorCounts;
  for (const value of Object.values(AiErrorCause)) {
    counts[value] = failed.filter((call) => call.cause === value).length;
  }

  const matching = cause === null ? failed : failed.filter((call) => call.cause === cause);
  const newestFirst = [...matching].sort((a, b) => b.at.getTime() - a.at.getTime());
  const rows = newestFirst.slice(0, ERROR_ROWS_LIMIT);

  return { rows, counts };
}

/** Tổng quan cửa sổ: lượt, thành công, độ trễ TB và P95. */
export type TraceTotals = {
  /** Tổng lượt gọi. */
  calls: number;
  /** Tỉ lệ thành công (0–1). */
  okRate: number | null;
  /** Độ trễ TB (ms). */
  avgMs: number | null;
  /** Độ trễ P95 (ms). */
  p95Ms: number | null;
  /** Số lượt không thành công (gồm hết lượt). */
  failed: number;
  /** Số lượt chạm giới hạn gói. */
  quota: number;
};

/**
 * Gom tổng cho thẻ KPI.
 * @param calls - lượt gọi trong nhật ký
 * @returns tổng lượt, tỉ lệ thành công, độ trễ TB và P95
 */
export function traceTotals(calls: readonly TraceCall[]): TraceTotals {
  const okCount = calls.filter((call) => call.outcome === AiCallOutcome.Ok).length;
  const durations = calls.map((call) => call.durationMs);

  const okRate = calls.length === 0 ? null : okCount / calls.length;
  const quota = calls.filter((call) => call.outcome === AiCallOutcome.Quota).length;
  const totals: TraceTotals = { calls: calls.length, okRate, avgMs: average(durations), p95Ms: p95(durations), failed: calls.length - okCount, quota };

  return totals;
}

/** Số liệu cộng dồn theo ngày từ `ai_job_usage` (token, chi phí quy đổi). */
export type UsageTotals = {
  /** Tổng lượt gọi. */
  calls: number;
  /** Tổng lượt lỗi. */
  failures: number;
  /** Token vào; null khi không nguồn nào trả. */
  tokensIn: number | null;
  /** Token ra; null khi không nguồn nào trả. */
  tokensOut: number | null;
  /** Chi phí quy đổi (USD); null khi không có giá. */
  costUsd: number | null;
};

/** Micro-USD trong một USD. */
const MICROS_PER_USD = 1_000_000;

/**
 * Cộng số đã biết, null chỉ khi mọi giá trị đều null.
 * @param values - các giá trị có thể thiếu
 * @returns tổng, hoặc null khi không có giá trị nào
 */
export function sumKnown(values: readonly (number | null)[]): number | null {
  const known = values.filter((value): value is number => value !== null);

  if (known.length === 0) return null;

  return known.reduce((sum, value) => sum + value, 0);
}

/**
 * Tổng lượt, token và chi phí từ thống kê theo việc — token/chi phí chỉ gồm nguồn có trả số.
 * @param summary - thống kê theo việc trong cửa sổ
 * @returns tổng cộng
 */
export function usageTotals(summary: readonly JobUsageSummary[]): UsageTotals {
  const costs = summary.map((row) => row.costMicros);
  const inTokens = summary.map((row) => row.tokensIn);
  const outTokens = summary.map((row) => row.tokensOut);
  const tokensIn = sumKnown(inTokens);
  const tokensOut = sumKnown(outTokens);
  const costMicros = sumKnown(costs);
  const costUsd = costMicros === null ? null : costMicros / MICROS_PER_USD;
  const calls = summary.reduce((sum, row) => sum + row.calls, 0);
  const failures = summary.reduce((sum, row) => sum + row.failures, 0);

  return { calls, failures, tokensIn, tokensOut, costUsd };
}
