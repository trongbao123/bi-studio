import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { aiCallLog, aiJobUsage } from "@/db/schema";
import { buildCallLogRow, type CallLogRow } from "./call-log";
import type { AiJobId } from "./jobs";

/** Token và chi phí một lượt gọi do CLI trả; thiếu thì null (không bịa, không về 0). */
export type CliUsage = { tokensIn: number | null; tokensOut: number | null; costUsd: number | null };

/** Giá tham chiếu API (USD cho 1 triệu token) theo model — chỉ để QUY ĐỔI, gói không tính tiền. */
export type PriceTable = Record<string, { inPerMTok: number; outPerMTok: number }>;

/**
 * Bảng giá quy đổi theo tên model đúng như router ghi (`model` của route). Chỉ thêm dòng đã đối chiếu với trang giá
 * chính thức của nhà cung cấp, kèm nguồn + ngày kiểm trong TSDoc dòng đó; chưa có dòng nào thì chi phí để null ("—").
 * Claude CLI trả sẵn `total_cost_usd` nên không cần bảng này.
 */
export const PRICE_PER_MTOK: PriceTable = {};

const TOKENS_PER_MTOK = 1_000_000;
const MICROS_PER_USD = 1_000_000;
const MS_PER_DAY = 86_400_000;
/** Tên nhà cung cấp ghi cho việc chạy trên máy mình (CPU runner hoặc Kaggle GPU). */
export const LOCAL_PROVIDER = "local";

export type UsageDelta = {
  day: string;
  job: string;
  provider: string;
  model: string;
  calls: number;
  failures: number;
  quotaHits: number;
  tokensIn: number | null;
  tokensOut: number | null;
  costMicros: number | null;
  durationMs: number;
  gpuSeconds: number;
};

export type UsageCall = {
  job: AiJobId;
  provider: string;
  model: string;
  ok: boolean;
  limited: boolean;
  durationMs: number;
  usage?: CliUsage | null;
  gpuSeconds?: number;
  /** Lỗi gốc của lượt thất bại — chỉ dùng để dựng thông điệp ở nhật ký lượt gọi. */
  error?: unknown;
  now?: Date;
};

/** Ngày thống kê theo giờ Việt Nam (khác `quotaDay` của ai_usage là giờ Pacific). */
export function vnDay(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
}

/** Model + token một lượt gọi để quy đổi chi phí. */
export type CostInput = { model: string; tokensIn: number | null; tokensOut: number | null };

/** Chi phí quy đổi (USD) theo bảng giá; thiếu token hoặc model chưa có giá thì null. */
export function estimateCostUsd(o: CostInput, prices: PriceTable = PRICE_PER_MTOK): number | null {
  const price = prices[o.model];
  if (!price || o.tokensIn === null || o.tokensOut === null) return null;
  return (o.tokensIn * price.inPerMTok + o.tokensOut * price.outPerMTok) / TOKENS_PER_MTOK;
}

function costMicrosOf(call: UsageCall, prices: PriceTable): number | null {
  const reported = call.usage?.costUsd ?? null;
  const costUsd = reported ?? estimateCostUsd({ model: call.model, tokensIn: call.usage?.tokensIn ?? null, tokensOut: call.usage?.tokensOut ?? null }, prices);
  return costUsd === null ? null : Math.round(costUsd * MICROS_PER_USD);
}

/** Một lượt gọi (hoặc một lần việc local chạy) thành dòng cộng dồn cho `ai_job_usage`. */
export function buildUsageDelta(call: UsageCall, prices: PriceTable = PRICE_PER_MTOK): UsageDelta {
  return {
    day: vnDay(call.now),
    job: call.job,
    provider: call.provider,
    model: call.model,
    calls: 1,
    failures: !call.ok && !call.limited ? 1 : 0,
    quotaHits: call.limited ? 1 : 0,
    tokensIn: call.usage?.tokensIn ?? null,
    tokensOut: call.usage?.tokensOut ?? null,
    costMicros: costMicrosOf(call, prices),
    durationMs: call.durationMs,
    gpuSeconds: call.gpuSeconds ?? 0,
  };
}

const addKnown = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

/** Cộng hai dòng cùng khoá; số đã biết cộng với số đã biết, null chỉ giữ nguyên khi cả hai đều null. */
export function mergeDeltas(a: UsageDelta, b: UsageDelta): UsageDelta {
  return {
    ...a,
    calls: a.calls + b.calls,
    failures: a.failures + b.failures,
    quotaHits: a.quotaHits + b.quotaHits,
    tokensIn: addKnown(a.tokensIn, b.tokensIn),
    tokensOut: addKnown(a.tokensOut, b.tokensOut),
    costMicros: addKnown(a.costMicros, b.costMicros),
    durationMs: a.durationMs + b.durationMs,
    gpuSeconds: a.gpuSeconds + b.gpuSeconds,
  };
}

const pending = new Set<Promise<void>>();

function upsertSet(delta: UsageDelta) {
  const add = (column: AnyPgColumn, value: number | null) => (value === null ? column : sql`coalesce(${column}, 0) + ${value}`);
  return {
    calls: sql`${aiJobUsage.calls} + ${delta.calls}`,
    failures: sql`${aiJobUsage.failures} + ${delta.failures}`,
    quotaHits: sql`${aiJobUsage.quotaHits} + ${delta.quotaHits}`,
    tokensIn: add(aiJobUsage.tokensIn, delta.tokensIn),
    tokensOut: add(aiJobUsage.tokensOut, delta.tokensOut),
    costMicros: add(aiJobUsage.costMicros, delta.costMicros),
    durationMs: sql`${aiJobUsage.durationMs} + ${delta.durationMs}`,
    gpuSeconds: sql`${aiJobUsage.gpuSeconds} + ${delta.gpuSeconds}`,
  };
}

/**
 * Ghi thống kê theo việc, KHÔNG chờ: Promise gom vào tập đang chờ để `drainPendingUsage()` đợi trước `process.exit`.
 * Có `log` thì ghi thêm một dòng `ai_call_log` (từng lượt, cho P95 và bảng lỗi). Lỗi DB chỉ cảnh báo, không làm hỏng việc chính.
 * @param delta - dòng cộng dồn theo ngày cho `ai_job_usage`
 * @param log - dòng nhật ký từng lượt (bỏ qua thì không ghi nhật ký)
 */
export function recordJobUsage(delta: UsageDelta, log?: CallLogRow): void {
  if (!process.env.DATABASE_URL) return;

  trackPending(Promise.resolve(db().insert(aiJobUsage).values(delta).onConflictDoUpdate({
    target: [aiJobUsage.day, aiJobUsage.job, aiJobUsage.provider, aiJobUsage.model],
    set: upsertSet(delta),
  })).then(() => undefined, (error: unknown) => console.warn("Không ghi được thống kê việc AI:", error)));
  if (log) {
    trackPending(Promise.resolve(db().insert(aiCallLog).values(log)).then(() => undefined, (error: unknown) => console.warn("Không ghi được nhật ký lượt gọi AI:", error)));
  }
}

/**
 * Đưa một lượt ghi vào tập đang chờ và tự gỡ khi xong.
 * @param write - lượt ghi đang bay
 */
function trackPending(write: Promise<void>): void {
  pending.add(write);
  void write.finally(() => pending.delete(write));
}

/** Chờ mọi lượt ghi thống kê đang bay xong — gọi trước `process.exit`. */
export async function drainPendingUsage(): Promise<void> {
  await Promise.all([...pending]);
}

export type LocalJobInput = { job: AiJobId; model: string };

/**
 * Chạy một việc local (giọng VieNeu, QC CPU…) và ghi thời gian: provider `local`, `gpuSeconds` 0 (giờ GPU Kaggle ghi riêng
 * qua `recordGpuUsage`). Lỗi vẫn ném lại nguyên vẹn sau khi ghi một lượt thất bại.
 */
export async function recordLocalJob<T>(input: LocalJobInput, work: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    const result = await work();
    recordLocalDuration(input, startedAt);
    return result;
  } catch (error) {
    recordLocalDuration(input, startedAt, false, error);
    throw error;
  }
}

/**
 * Ghi một lượt việc local đã chạy từ `startedAt` (ms) tới giờ — cho nơi không bọc được việc trong một hàm.
 * @param input - việc và model đã chạy
 * @param startedAt - mốc bắt đầu (ms từ epoch)
 * @param ok - lượt thành công
 * @param error - lỗi gốc khi thất bại, dùng cho thông điệp ở nhật ký
 */
export function recordLocalDuration({ job, model }: LocalJobInput, startedAt: number, ok = true, error?: unknown): void {
  const call: UsageCall = { job, provider: LOCAL_PROVIDER, model, ok, limited: false, durationMs: Date.now() - startedAt, error };
  recordJobUsage(buildUsageDelta(call), buildCallLogRow(call));
}

/** Trần chờ ghi thống kê trước khi thoát (ms): DB treo không được giữ job Actions sống tới timeout. */
export const USAGE_DRAIN_TIMEOUT_MS = 30_000;

const MS_PER_SECOND = 1000;

/** Thoát tiến trình sau khi mọi lượt ghi thống kê đã xong — dùng thay `process.exit` ở mọi điểm vào CLI có gọi AI. */
export async function exitWhenUsageSettled(code: number): Promise<never> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timedOut = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), USAGE_DRAIN_TIMEOUT_MS); });
  const outcome = await Promise.race([drainPendingUsage().then(() => "drained" as const), timedOut]);

  clearTimeout(timer);
  if (outcome === "timeout") {
    const timeoutSeconds = USAGE_DRAIN_TIMEOUT_MS / MS_PER_SECOND;
    console.warn(`⚠️ Ghi thống kê AI quá ${timeoutSeconds}s — thoát luôn, bỏ phần chưa ghi.`);
  }
  process.exit(code);
}

export type JobUsageRow = UsageDelta;

export type JobUsageSummary = UsageDelta & {
  avgDurationMs: number;
  /** Chi tiết từng tuyến (provider + model) của việc, cộng dồn các ngày trong cửa sổ. */
  routes: UsageDelta[];
};

const routeKey = (row: UsageDelta) => `${row.provider}\u0000${row.model}`;

function groupBy<T>(items: T[], keyOf: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return [...groups.values()];
}

/** Gom dòng `ai_job_usage` theo việc trong `days` ngày gần nhất (giờ VN, tính cả hôm nay), kèm chi tiết từng tuyến. */
export function jobUsageSummary(rows: JobUsageRow[], days: number, now = new Date()): JobUsageSummary[] {
  const firstDay = vnDay(new Date(now.getTime() - (days - 1) * MS_PER_DAY));
  const inWindow = rows.filter((row) => row.day >= firstDay);
  return groupBy(inWindow, (row) => row.job).map((jobRows) => {
    const total = jobRows.reduce(mergeDeltas);
    const routes = groupBy(jobRows, routeKey).map((routeRows) => routeRows.reduce(mergeDeltas));
    return { ...total, avgDurationMs: Math.round(total.durationMs / total.calls), routes };
  });
}
