/** Lỗi kho prompt: thiếu khoá, sai loại, thiếu biến, chưa nạp hoặc DB không tới được. Không bao giờ chứa nội dung prompt. */
export class PromptPackError extends Error {
  /** Khoá registry không có trong pack. */
  readonly missing: readonly string[];
  /** Khoá có trong pack nhưng sai loại hoặc sai biến. */
  readonly invalid: readonly string[];

  constructor(message: string, detail: { missing?: readonly string[]; invalid?: readonly string[] } = {}) {
    super(message);
    this.name = "PromptPackError";
    this.missing = detail.missing ?? [];
    this.invalid = detail.invalid ?? [];
  }
}
