import type { ChapterActState } from "@/lib/story/enums/ChapterActState.enum";

/** Một hồi đã gộp số từ, trạng thái và nhịp, dùng chung cho cột trái, timeline, thẻ và bảng dàn ý. */
export interface ActView {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Nhãn ngắn của hồi. */
  label: string;
  /** Tỷ lệ độ dài của hồi, phần trăm. */
  share: number;
  /** Số từ đã viết trong hồi. */
  written: number;
  /** Số từ mục tiêu của hồi. */
  target: number;
  /** Trạng thái hồi. */
  state: ChapterActState;
  /** Các nhịp thuộc hồi. */
  beats: string[];
}
