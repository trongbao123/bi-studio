import { AiErrorCause } from "./call-log";
import { AiSourceId, TraceRange } from "./trace-model";
import { isCrewRoleId, type CrewRoleId } from "@/lib/crew/roster";

/** Bộ lọc của trang Theo dõi AI đã kiểm qua danh sách cho phép. */
export type TraceParams = {
  /** Cửa sổ thời gian. */
  range: TraceRange;
  /** Lọc theo vai; null = tất cả. */
  role: CrewRoleId | null;
  /** Lọc theo nguồn; null = tất cả. */
  source: AiSourceId | null;
  /** Lọc bảng lỗi theo nguyên nhân; null = tất cả. */
  cause: AiErrorCause | null;
};

/** Cửa sổ mặc định. */
const DEFAULT_RANGE = TraceRange.Week;

/**
 * Giá trị đơn của một tham số URL.
 * @param value - giá trị thô (chuỗi, mảng hoặc không có)
 * @returns chuỗi nếu là chuỗi đơn, ngược lại undefined
 */
function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Chọn giá trị enum nếu nằm trong danh sách cho phép.
 * @param allowed - các giá trị hợp lệ
 * @param value - giá trị thô
 * @returns giá trị hợp lệ hoặc null
 */
function pick<T extends string>(allowed: readonly T[], value: string | undefined): T | null {
  return allowed.find((item) => item === value) ?? null;
}

/**
 * Đọc bộ lọc từ query string; mọi giá trị lạ về mặc định.
 * @param query - tham số URL thô
 * @returns bộ lọc hợp lệ
 */
export function parseTraceParams(query: Record<string, string | string[] | undefined>): TraceParams {
  const role = single(query.frole);

  const range = pick(Object.values(TraceRange), single(query.range)) ?? DEFAULT_RANGE;
  const source = pick(Object.values(AiSourceId), single(query.fsrc));
  const cause = pick(Object.values(AiErrorCause), single(query.cause));
  const validRole = role !== undefined && isCrewRoleId(role) ? role : null;

  return { range, role: validRole, source, cause };
}
