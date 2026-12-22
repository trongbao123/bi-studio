/** Dựng toàn bộ dữ liệu trang Theo dõi AI từ nhật ký lượt gọi — thuần, không đụng DB. */
import { ROSTER, type CrewRoleId } from "@/lib/crew/roster";
import { teamTitle } from "@/lib/crew/team-model";
import type { AiErrorCause } from "./call-log";
import { FILTER_ALL, SOURCE_LABELS } from "./constants/trace.constant";
import { FilterScope } from "./enums/FilterScope.enum";
import type { JobUsageSummary } from "./job-usage";
import type { QuotaRow } from "./quota-rows";
import type { TraceParams } from "./trace-params";
import { AiSourceId, TraceRange, bucketCalls, errorRows, sourceStats, traceSourceOf, traceTotals, usageTotals, type ErrorCounts, type SourceStat, type TraceBucket, type TraceCall, type TraceTotals, type UsageTotals } from "./trace-model";

/** Mili giây trong một giờ. */
const MS_PER_HOUR = 3_600_000;

/** Số giờ của từng cửa sổ. */
const WINDOW_HOURS: Record<TraceRange, number> = { [TraceRange.Day]: 24, [TraceRange.Week]: 168, [TraceRange.Month]: 720 };

/** Số vai hiển thị ở khối "Lượt gọi theo vai". */
const ROLE_CALLS_LIMIT = 9;

/** Đầu vào dựng trang. */
export type TraceViewInput = {
  /** Nhật ký lượt gọi, gồm cả kỳ trước (tối đa hai lần cửa sổ). */
  calls: readonly TraceCall[];
  /** Thống kê theo việc của cửa sổ hiện tại (token, chi phí). */
  usage: readonly JobUsageSummary[];
  /** Hạn mức từng nguồn. */
  quotas: readonly QuotaRow[];
  /** Bộ lọc đã kiểm. */
  params: TraceParams;
  /** Mốc "bây giờ". */
  now: Date;
};

/** Tuỳ chọn của ô chọn Vai/Nguồn. */
export type FilterOption = {
  /** Giá trị URL ("all" = tất cả). */
  value: string;
  /** Nhãn hiển thị. */
  label: string;
  /** Số lượt gọi tương ứng. */
  calls: number;
};

/** Lượt gọi của một vai. */
export type RoleCallStat = {
  /** Id vai. */
  id: CrewRoleId;
  /** Tên hiển thị. */
  title: string;
  /** Số lượt gọi. */
  calls: number;
};

/** Một dòng bảng lỗi. */
export type ErrorRowView = {
  /** Lúc lỗi. */
  at: Date;
  /** Tên vai, hoặc id việc khi việc không thuộc vai nào. */
  roleTitle: string;
  /** Nguồn AI. */
  source: AiSourceId;
  /** Model đã chạy. */
  model: string;
  /** Nguyên nhân. */
  cause: AiErrorCause | null;
  /** Thông điệp lỗi rút gọn. */
  message: string;
  /** Thời gian chờ (ms). */
  durationMs: number;
};

/** Dữ liệu trình bày trang Theo dõi AI. */
export type TraceView = {
  /** Tổng quan kỳ này. */
  totals: TraceTotals;
  /** Tổng quan kỳ trước; null khi kỳ trước không có lượt nào. */
  previousTotals: TraceTotals | null;
  /** Token và chi phí từ thống kê theo ngày. */
  usage: UsageTotals;
  /** Cột biểu đồ theo thời gian. */
  buckets: TraceBucket[];
  /** Thống kê từng nguồn. */
  sources: SourceStat[];
  /** Hạn mức từng nguồn. */
  quotas: QuotaRow[];
  /** Lượt gọi theo vai, giảm dần. */
  roleCalls: RoleCallStat[];
  /** Bảng lỗi và số lỗi theo nguyên nhân. */
  errors: { rows: ErrorRowView[]; counts: ErrorCounts };
  /** Tuỳ chọn ô chọn Vai. */
  roleOptions: FilterOption[];
  /** Tuỳ chọn ô chọn Nguồn. */
  sourceOptions: FilterOption[];
};

/** Việc → vai phụ trách (vai đầu tiên trong sổ nhân sự có việc đó). */
const ROLE_OF_JOB = new Map<string, CrewRoleId>();
for (const role of ROSTER) {
  for (const job of role.jobs) ROLE_OF_JOB.set(job, role.id);
}

/**
 * Phần trăm thay đổi so với kỳ trước.
 * @param current - giá trị kỳ này
 * @param previous - giá trị kỳ trước
 * @returns tỉ lệ đổi (0,1 = +10%); null khi thiếu số hoặc kỳ trước bằng 0
 */
export function percentChange(current: number | null, previous: number | null): number | null {
  const missing = current === null || previous === null;
  if (missing || previous === 0) return null;

  return (current - previous) / previous;
}

/**
 * Tách nhật ký thành kỳ này và kỳ liền trước cùng độ dài.
 * @param calls - nhật ký lượt gọi
 * @param range - cửa sổ thời gian
 * @param now - mốc "bây giờ"
 * @returns hai danh sách lượt gọi
 */
export function splitWindow(calls: readonly TraceCall[], range: TraceRange, now: Date): { current: TraceCall[]; previous: TraceCall[] } {
  const windowMs = WINDOW_HOURS[range] * MS_PER_HOUR;
  const currentStart = now.getTime() - windowMs;
  const previousStart = currentStart - windowMs;
  const isCurrent = (call: TraceCall) => call.at.getTime() > currentStart;
  const isPrevious = (call: TraceCall) => !isCurrent(call) && call.at.getTime() > previousStart;
  const current = calls.filter(isCurrent);
  const previous = calls.filter(isPrevious);

  return { current, previous };
}

/**
 * Vai phụ trách một việc.
 * @param job - id việc AI
 * @returns id vai, hoặc null khi việc không thuộc vai nào
 */
export function roleOfJob(job: string): CrewRoleId | null {
  return ROLE_OF_JOB.get(job) ?? null;
}

/**
 * Đếm lượt gọi theo khoá, giảm dần.
 * @param calls - lượt gọi
 * @param keyOf - cách lấy khoá của một lượt
 * @returns cặp khoá và số lượt, nhiều nhất trước
 */
function countBy<K extends string>(calls: readonly TraceCall[], keyOf: (call: TraceCall) => K | null): [K, number][] {
  const counts = new Map<K, number>();
  for (const call of calls) {
    const key = keyOf(call);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * Dựng tuỳ chọn ô chọn: "Tất cả" đứng đầu.
 * @param allLabel - nhãn "Tất cả"
 * @param total - tổng lượt
 * @param counted - cặp giá trị và số lượt
 * @param labelOf - nhãn từng giá trị
 * @returns danh sách tuỳ chọn
 */
function optionsOf(allLabel: string, total: number, counted: [string, number][], labelOf: (value: string) => string): FilterOption[] {
  const rest = counted.map(([value, calls]): FilterOption => ({ value, label: labelOf(value), calls }));

  return [{ value: FILTER_ALL, label: allLabel, calls: total }, ...rest];
}

/**
 * Áp bộ lọc Vai và Nguồn.
 * @param calls - lượt gọi
 * @param params - bộ lọc đã kiểm
 * @param skip - bỏ qua bộ lọc nào khi dựng tuỳ chọn của chính nó
 * @returns lượt gọi còn lại
 */
function filterCalls(calls: readonly TraceCall[], params: TraceParams, skip: FilterScope | null): TraceCall[] {
  const roleFree = skip === FilterScope.Role || params.role === null;
  const sourceFree = skip === FilterScope.Source || params.source === null;
  const byRole = (call: TraceCall) => roleFree || roleOfJob(call.job) === params.role;
  const bySource = (call: TraceCall) => sourceFree || traceSourceOf(call.provider, call.model) === params.source;

  return calls.filter((call) => byRole(call) && bySource(call));
}

/**
 * Dòng lỗi để hiển thị.
 * @param call - lượt gọi lỗi
 * @returns dòng bảng lỗi
 */
function toErrorRow(call: TraceCall): ErrorRowView {
  const role = roleOfJob(call.job);
  const roleTitle = role === null ? call.job : teamTitle(role);
  const row: ErrorRowView = {
    at: call.at,
    roleTitle,
    source: traceSourceOf(call.provider, call.model),
    model: call.model,
    cause: call.cause,
    message: call.errorMessage ?? "Không có thông điệp lỗi.",
    durationMs: call.durationMs,
  };

  return row;
}

/** Phần của trang phụ thuộc vào bộ lọc chéo: tuỳ chọn ô chọn, nguồn và lượt theo vai. */
type CrossFilterParts = Pick<TraceView, "roleOptions" | "sourceOptions" | "sources" | "roleCalls">;

/**
 * Dựng phần phụ thuộc bộ lọc chéo: ô chọn Vai đếm theo bộ lọc Nguồn và ngược lại.
 * @param current - lượt gọi kỳ này, chưa lọc
 * @param params - bộ lọc đã kiểm
 * @returns tuỳ chọn ô chọn, thống kê nguồn và lượt gọi theo vai
 */
function crossFilterParts(current: readonly TraceCall[], params: TraceParams): CrossFilterParts {
  const forRoleOptions = filterCalls(current, params, FilterScope.Role);
  const forSourceOptions = filterCalls(current, params, FilterScope.Source);
  const roleCounts = countBy(forRoleOptions, (call) => roleOfJob(call.job));
  const sourceCounts = countBy(forSourceOptions, (call) => traceSourceOf(call.provider, call.model));
  const roleLabel = (id: string) => teamTitle(id as CrewRoleId);
  const sourceLabel = (id: string) => SOURCE_LABELS[id as AiSourceId];
  const toRoleCall = ([id, calls]: [CrewRoleId, number]): RoleCallStat => ({ id, title: teamTitle(id), calls });

  const parts: CrossFilterParts = {
    roleOptions: optionsOf("Tất cả vai", forRoleOptions.length, roleCounts, roleLabel),
    sourceOptions: optionsOf("Tất cả nguồn", forSourceOptions.length, sourceCounts, sourceLabel),
    sources: sourceStats(forRoleOptions),
    roleCalls: roleCounts.slice(0, ROLE_CALLS_LIMIT).map(toRoleCall),
  };

  return parts;
}

/**
 * Dựng toàn bộ dữ liệu trang Theo dõi AI.
 * @param measurements - nhật ký, thống kê ngày, hạn mức, bộ lọc và mốc thời gian
 * @returns dữ liệu trình bày
 */
export function buildTraceView(measurements: TraceViewInput): TraceView {
  const { params, now } = measurements;
  const { current, previous } = splitWindow(measurements.calls, params.range, now);
  const scoped = filterCalls(current, params, null);
  const previousScoped = filterCalls(previous, params, null);
  const errors = errorRows(scoped, params.cause);
  const errorViews = errors.rows.map(toErrorRow);
  const previousTotals = previousScoped.length === 0 ? null : traceTotals(previousScoped);
  const view: TraceView = {
    totals: traceTotals(scoped),
    previousTotals,
    usage: usageTotals(measurements.usage),
    buckets: bucketCalls(scoped, params.range, now),
    quotas: [...measurements.quotas],
    errors: { rows: errorViews, counts: errors.counts },
    ...crossFilterParts(current, params),
  };

  return view;
}
