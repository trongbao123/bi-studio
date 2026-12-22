import { FilterKey } from "./enums/FilterKey.enum";
import { FILTER_ALL } from "./constants/trace.constant";
import type { TraceParams } from "./trace-params";
import { TraceRange } from "./trace-model";

export { FilterKey };

/** Đường dẫn trang Theo dõi AI. */
export const TRACE_PATH = "/studio/ai/trace";

/** Cửa sổ mặc định: không cần ghi vào URL. */
const DEFAULT_RANGE = TraceRange.Week;

/**
 * Đường dẫn Theo dõi AI sau khi đổi một phần bộ lọc; giá trị mặc định/"tất cả" được bỏ khỏi URL.
 * @param current - bộ lọc hiện tại
 * @param patch - phần đổi (role/source dùng "all" để bỏ lọc)
 * @returns đường dẫn kèm query
 */
export function traceHref(current: TraceParams, patch: Partial<Record<"range" | "frole" | "fsrc" | "cause", string>>): string {
  const next = new URLSearchParams();
  const merged = { range: current.range as string, frole: current.role ?? FILTER_ALL, fsrc: current.source ?? FILTER_ALL, cause: current.cause ?? FILTER_ALL, ...patch };
  if (merged.range !== DEFAULT_RANGE) next.set("range", merged.range);
  if (merged.frole !== FILTER_ALL) next.set("frole", merged.frole);
  if (merged.fsrc !== FILTER_ALL) next.set("fsrc", merged.fsrc);
  if (merged.cause !== FILTER_ALL) next.set("cause", merged.cause);

  const query = next.toString();

  return query ? `${TRACE_PATH}?${query}` : TRACE_PATH;
}

/**
 * URL cho từng giá trị của một ô chọn lọc, dựng từ giá trị thật (không dùng mẫu thay chữ).
 * @param current - bộ lọc hiện tại
 * @param key - tham số của ô chọn: `frole` hoặc `fsrc`
 * @param values - các giá trị của ô chọn (gồm "all")
 * @returns bảng giá trị → URL
 */
export function filterHrefs(current: TraceParams, key: FilterKey, values: readonly string[]): Record<string, string> {
  const hrefs: Record<string, string> = {};
  for (const value of values) hrefs[value] = traceHref(current, { [key]: value });

  return hrefs;
}
