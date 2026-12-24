const CONTROL_SELECTOR = "a, button, input, summary";

const ROW_LINK_SELECTOR = "[data-video-row] a";

/** Phần tử đang có focus, chỉ những gì cần để nhận ra nút. */
export interface FocusTarget {
  /** Tổ tiên gần nhất khớp bộ chọn. */
  closest: (selector: string) => { matches: (selector: string) => boolean } | null;
}

/**
 * Nút, ô chọn và liên kết tự dùng phím Enter. Liên kết của dòng video thì không: bấm chuột xong focus còn ở đó,
 * Enter phải mở tiến trình của video đang chọn.
 * @param target - phần tử đang có focus
 * @returns để trình duyệt tự xử lý Enter
 */
export function usesEnterItself(target: FocusTarget): boolean {
  const control = target.closest(CONTROL_SELECTOR);

  return control !== null && !control.matches(ROW_LINK_SELECTOR);
}
