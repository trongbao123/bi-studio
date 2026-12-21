import { ChapterActState } from "@/lib/story/enums/ChapterActState.enum";

/** Mốc phần trăm đầy một thanh tiến độ. */
export const PERCENT_FULL = 100;

/**
 * Số từ theo định dạng vi-VN, dấu chấm ngăn hàng nghìn.
 * @param words - Số từ.
 * @returns Chuỗi số.
 */
export function formatWords(words: number): string {
  return words.toLocaleString("vi-VN");
}

/**
 * Phần trăm đã viết so với mục tiêu, kẹp tối đa 100; mục tiêu bằng 0 trả 0.
 * @param written - Số từ đã viết.
 * @param target - Số từ mục tiêu.
 * @returns Số nguyên từ 0 đến 100.
 */
export function wordPercent(written: number, target: number): number {
  if (target <= 0) {
    return 0;
  }

  const ratio = written / target;
  const percent = Math.round(ratio * PERCENT_FULL);

  return Math.min(PERCENT_FULL, percent);
}

/**
 * Lớp CSS của trạng thái hồi; hồi chưa viết không có lớp.
 * @param state - Trạng thái hồi.
 * @returns Tên lớp hoặc chuỗi rỗng.
 */
export function actStateClass(state: ChapterActState): string {
  return state === ChapterActState.Pending ? "" : state;
}
