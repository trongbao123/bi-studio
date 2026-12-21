import type { Chapter } from "@/db/schema";
import { CHAPTER_LIST_MAX_ROWS, CHAPTER_LIST_WINDOW_RADIUS } from "./constants/chapter-page.constant";
import { ChapterStatus } from "./enums/ChapterStatus.enum";

/** Một dòng trong cột chương bên trái. */
export interface ChapterListRow {
  /** Mã chương. */
  id: number;
  /** Số chương trong truyện. */
  number: number;
  /** Tiêu đề đầy đủ. */
  title: string;
  /** Trạng thái duyệt. */
  status: Chapter["status"];
  /** Số từ của chương, 0 khi chưa viết. */
  words: number;
}

/** Số chương theo trạng thái ở đầu cột chương. */
export interface ChapterListSummary {
  /** Chương đã duyệt. */
  approved: number;
  /** Chương có bản nháp chờ duyệt. */
  pending: number;
  /** Chương mới có dàn ý. */
  outline: number;
  /** Tổng số chương. */
  total: number;
}

/** Chương liền trước và liền sau trong danh sách. */
export interface ChapterNeighbours {
  /** Chương liền trước, null ở chương đầu. */
  previous: ChapterListRow | null;
  /** Chương liền sau, null ở chương cuối. */
  next: ChapterListRow | null;
}

/**
 * Đếm chương theo trạng thái.
 * @param rows - Các chương của truyện.
 * @returns Số chương đã duyệt, chờ duyệt, dàn ý và tổng.
 */
export function chapterListSummary(rows: readonly ChapterListRow[]): ChapterListSummary {
  const countOf = (status: ChapterStatus): number => rows.filter((row) => row.status === status).length;

  return {
    approved: countOf(ChapterStatus.Approved),
    pending: countOf(ChapterStatus.Draft),
    outline: countOf(ChapterStatus.Outline),
    total: rows.length,
  };
}

/**
 * Chương liền trước và liền sau theo thứ tự số chương, kể cả khi số chương đứt quãng.
 * @param rows - Các chương của truyện, thứ tự bất kỳ.
 * @param currentId - Mã chương hiện tại.
 * @returns Hai chương kề, null ở đầu mút hoặc khi không tìm thấy chương hiện tại.
 */
export function chapterNeighbours(rows: readonly ChapterListRow[], currentId: number): ChapterNeighbours {
  const sorted = [...rows].sort((a, b) => a.number - b.number);
  const index = sorted.findIndex((row) => row.id === currentId);
  if (index === -1) {
    return { previous: null, next: null };
  }

  return { previous: sorted[index - 1] ?? null, next: sorted[index + 1] ?? null };
}

/**
 * Giữ nguyên danh sách tới trần, vượt trần thì chỉ lấy cửa sổ quanh chương hiện tại.
 * @param rows - Các chương theo thứ tự số chương.
 * @param currentId - Mã chương hiện tại.
 * @returns Danh sách hiển thị.
 */
export function chapterListWindow(rows: readonly ChapterListRow[], currentId: number): ChapterListRow[] {
  if (rows.length <= CHAPTER_LIST_MAX_ROWS) {
    return [...rows];
  }

  const index = rows.findIndex((row) => row.id === currentId);
  const windowStart = index - CHAPTER_LIST_WINDOW_RADIUS;
  const windowEnd = index + CHAPTER_LIST_WINDOW_RADIUS + 1;
  const from = Math.max(0, windowStart);
  const to = Math.min(rows.length, windowEnd);

  return rows.slice(from, to);
}
