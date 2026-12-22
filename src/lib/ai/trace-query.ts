import { gte } from "drizzle-orm";
import { db } from "@/db";
import { aiCallLog } from "@/db/schema";
import { loadJobUsage } from "./job-usage-query";
import type { JobUsageSummary } from "./job-usage";
import { loadPlanLimits } from "./plan-limits-store";
import { buildQuotaRows, type QuotaRow } from "./quota-rows";
import type { AiCallOutcome, AiErrorCause } from "./call-log";
import { TraceRange, type TraceCall } from "./trace-model";
import { fetchKaggleGpuQuota, type KaggleQuota } from "@/lib/kaggle-quota";

/** Mili giây trong một giờ. */
const MS_PER_HOUR = 3_600_000;

/** Số giờ của từng cửa sổ; nhật ký đọc gấp đôi để có kỳ trước. */
const WINDOW_HOURS: Record<TraceRange, number> = { [TraceRange.Day]: 24, [TraceRange.Week]: 168, [TraceRange.Month]: 720 };

/** Số ngày của thống kê token/chi phí tương ứng với từng cửa sổ (theo ngày giờ VN). */
const USAGE_DAYS: Record<TraceRange, number> = { [TraceRange.Day]: 1, [TraceRange.Week]: 7, [TraceRange.Month]: 30 };

/** Số dòng nhật ký đọc tối đa một lần. */
const CALL_LOG_READ_LIMIT = 60_000;

/** Kết quả đọc nhật ký lượt gọi. */
export type CallLogResult = {
  /** Đọc được. */
  ok: boolean;
  /** Lượt gọi trong hai lần cửa sổ, mới nhất trước. */
  calls: TraceCall[];
};

/** Dữ liệu thô của trang Theo dõi AI. */
export type TraceData = {
  /** Nhật ký lượt gọi. */
  log: CallLogResult;
  /** Thống kê theo việc (token, chi phí). */
  usage: JobUsageSummary[];
  /** Thống kê theo việc có đọc được không. */
  usageOk: boolean;
  /** Hạn mức từng nguồn. */
  quotas: QuotaRow[];
};

/**
 * Đọc nhật ký lượt gọi trong hai lần cửa sổ (kỳ này và kỳ trước).
 * @param range - cửa sổ thời gian
 * @param now - mốc "bây giờ"
 * @returns nhật ký; `ok: false` khi DB lỗi hoặc chưa cấu hình
 */
export async function loadCallLog(range: TraceRange, now = new Date()): Promise<CallLogResult> {
  if (!process.env.DATABASE_URL && !process.env.DB_URL) return { ok: false, calls: [] };

  const lookbackMs = WINDOW_HOURS[range] * 2 * MS_PER_HOUR;
  const since = new Date(now.getTime() - lookbackMs);
  try {
    const rows = await db().select().from(aiCallLog).where(gte(aiCallLog.at, since)).orderBy(aiCallLog.at).limit(CALL_LOG_READ_LIMIT);
    const toCall = (row: (typeof rows)[number]): TraceCall => ({
      at: row.at,
      job: row.job,
      provider: row.provider,
      model: row.model,
      outcome: row.outcome as AiCallOutcome,
      cause: row.cause as AiErrorCause | null,
      errorMessage: row.errorMessage,
      durationMs: row.durationMs,
    });

    const calls = rows.map(toCall);

    return { ok: true, calls };
  } catch (error) {
    console.warn("Không đọc được nhật ký lượt gọi AI:", error);

    return { ok: false, calls: [] };
  }
}

/**
 * Đọc giờ GPU Kaggle tuần này; không đọc được thì null và ghi cảnh báo (hạn mức GPU sẽ hiện "—").
 * @returns giờ GPU hoặc null
 */
export async function loadKaggleQuota(): Promise<KaggleQuota | null> {
  try {
    return await fetchKaggleGpuQuota();
  } catch (error) {
    console.warn("Không đọc được giờ GPU Kaggle:", error);

    return null;
  }
}

/**
 * Đọc dữ liệu thô cho trang Theo dõi AI; từng phần lỗi không làm hỏng phần khác.
 * @param range - cửa sổ thời gian
 * @returns nhật ký, thống kê theo việc và hạn mức
 */
export async function loadTraceData(range: TraceRange): Promise<TraceData> {
  const [log, usage, plan, kaggle] = await Promise.all([
    loadCallLog(range),
    loadJobUsage(USAGE_DAYS[range]),
    loadPlanLimits(),
    loadKaggleQuota(),
  ]);
  const quotas = buildQuotaRows({ plan, kaggle });

  return { log, usage: usage.summary, usageOk: usage.ok, quotas };
}
