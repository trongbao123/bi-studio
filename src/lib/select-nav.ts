/** Logic thuần của ô chọn tuỳ biến (Select): nhóm, lọc, di chuyển con trỏ, gõ nhanh để nhảy. Không đụng DOM. */

export type NavOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Tên nhóm; các option cùng nhóm được gom dưới một tiêu đề, theo thứ tự xuất hiện đầu tiên. */
  group?: string;
};

export type OptionGroup<T extends NavOption> = { label: string | null; items: T[] };

/** Gom option theo `group` (giữ thứ tự xuất hiện). Option không nhóm đứng đầu, không tiêu đề. */
export function groupOptions<T extends NavOption>(options: readonly T[]): OptionGroup<T>[] {
  const ungrouped = options.filter((o) => !o.group);
  const names = [...new Set(options.flatMap((o) => (o.group ? [o.group] : [])))];
  const groups: OptionGroup<T>[] = names.map((label) => ({ label, items: options.filter((o) => o.group === label) }));
  return ungrouped.length > 0 ? [{ label: null, items: [...ungrouped] }, ...groups] : groups;
}

/** Bỏ dấu + chữ thường để tìm "thanh binh" ra "Thanh Bình". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/** Giữ option có nhãn, mô tả hoặc nhóm chứa chuỗi tìm (không phân biệt hoa thường/dấu). Chuỗi rỗng = giữ hết. */
export function filterOptions<T extends NavOption>(options: readonly T[], query: string): T[] {
  const q = fold(query.trim());
  if (!q) return [...options];
  return options.filter((o) => fold(`${o.label} ${o.description ?? ""} ${o.group ?? ""}`).includes(q));
}

export type NavKey = "ArrowDown" | "ArrowUp" | "Home" | "End";

/** Vị trí con trỏ kế tiếp trong danh sách phẳng, bỏ qua option bị khoá; -1 nếu không còn option nào chọn được. */
export function moveActive(options: readonly NavOption[], from: number, key: NavKey): number {
  const enabled = (i: number) => !options[i]?.disabled;
  const indexes = options.map((_, i) => i).filter(enabled);
  if (indexes.length === 0) return -1;
  if (key === "Home") return indexes[0];
  if (key === "End") return indexes[indexes.length - 1];
  if (key === "ArrowDown") return indexes.find((i) => i > from) ?? indexes[indexes.length - 1];
  return [...indexes].reverse().find((i) => i < from) ?? indexes[0];
}

/**
 * Gõ nhanh: gõ cùng một chữ lặp lại thì xoay vòng giữa các option bắt đầu bằng chữ đó;
 * gõ nhiều chữ thì khớp tiền tố cả chuỗi bắt đầu từ vị trí hiện tại. Trả -1 nếu không có.
 */
export function typeaheadMatch(options: readonly NavOption[], buffer: string, from: number): number {
  const q = fold(buffer);
  if (!q) return -1;
  const repeated = [...q].every((c) => c === q[0]);
  const needle = repeated ? q[0] : q;
  const startsAt = repeated ? from + 1 : from;
  const order = options.map((_, i) => (i + Math.max(startsAt, 0)) % options.length);
  return order.find((i) => !options[i].disabled && fold(options[i].label).startsWith(needle)) ?? -1;
}

/**
 * Chữ trên nút của ô chọn: "Vai: Tất cả vai" khi có tiền tố, chỉ nhãn khi không, placeholder khi chưa chọn.
 * @param prefix - nhãn tiền tố (vd "Vai")
 * @param label - nhãn mục đang chọn
 * @param placeholder - chữ khi chưa chọn mục nào
 * @returns chữ hiển thị trên nút
 */
export function selectTriggerText(prefix: string | undefined, label: string | undefined, placeholder: string): string {
  if (label === undefined) return placeholder;

  return prefix ? `${prefix}: ${label}` : label;
}
