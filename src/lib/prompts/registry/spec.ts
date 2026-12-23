import { PromptKind } from "../enums/PromptKind.enum";

export { PromptKind };

/** Khai báo công khai của một khoá: loại và danh sách biến cho phép (không có nội dung). */
export type PromptSpec = {
  /** Loại giá trị. */
  kind: PromptKind;
  /** Biến `{{ten}}` template phải dùng đúng bộ này; list luôn rỗng. */
  vars: readonly string[];
  /** Thiếu hoặc sai khoá này không chặn pack; chỉ lỗi khi có nơi dùng tới. */
  optional?: boolean;
};

/** Đánh dấu khoá của một kênh chưa chắc đã seed. */
export function optional(spec: PromptSpec): PromptSpec {
  return { ...spec, optional: true };
}

/** Khai báo template với các biến. */
export function text(...vars: string[]): PromptSpec {
  return { kind: PromptKind.Text, vars };
}

/** Khai báo danh sách chuỗi. */
export function list(): PromptSpec {
  return { kind: PromptKind.List, vars: [] };
}
