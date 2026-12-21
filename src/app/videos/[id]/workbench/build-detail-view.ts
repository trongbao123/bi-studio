import { NO_SAVE_TEXT, REVIEWED_TEXT, UNREVIEWED_TEXT } from "./constants/workbench.constant";
import { VIEW_LOCALE, VIEW_TIME_ZONE } from "../constants/video-detail.constant";

/** Một mục lịch sử chỉnh sửa, mới nhất đứng đầu. */
export interface SavedEntry {
  /** Mốc ghi, ISO 8601. */
  createdAt: string;
}

/** Các phần ghép nên dòng phụ dưới tên video. */
export interface SubtitleParts {
  /** Tên kênh. */
  channel: string;
  /** Số chương. */
  chapterNo: number;
  /** Mã video, ghi sau dấu # trong dòng phụ. */
  videoId: number;
  /** Nhãn lưu gần nhất, null khi không có. */
  savedLabel: string | null;
}

/** Bản xuất đã soát và bản đang xem. */
export interface ReviewedFacts {
  /** Bản xuất mà QC đã soát, undefined khi chưa có. */
  reviewedAssetId: number | undefined;
  /** Bản dài đang xem, null khi chưa có. */
  currentAssetId: number | null;
}

/**
 * Nhãn lần lưu gần nhất theo giờ Việt Nam.
 *
 * @param entries - Lịch sử chỉnh sửa, mới nhất đứng đầu; null với video không có lịch sử (kênh khác).
 * @returns "Đã lưu hh:mm:ss"; "Chưa có bản lưu mới" khi rỗng hoặc mốc hỏng; null khi không có lịch sử.
 */
export function savedLabelOf(entries: readonly SavedEntry[] | null): string | null {
  if (entries === null) return null;

  const latest = entries[0];
  const savedAt = latest ? new Date(latest.createdAt) : null;
  if (savedAt === null || Number.isNaN(savedAt.getTime())) return NO_SAVE_TEXT;

  const clock = savedAt.toLocaleTimeString(VIEW_LOCALE, { timeZone: VIEW_TIME_ZONE, hour12: false });

  return `Đã lưu ${clock}`;
}

/**
 * Dòng phụ dưới tên video.
 *
 * @param parts - Kênh, chương, mã video và nhãn lưu.
 * @returns Các phần nối bằng " · ", bỏ nhãn lưu khi null.
 */
export function workbenchSubtitle({ channel, chapterNo, videoId, savedLabel }: SubtitleParts): string {
  const parts = [channel, `Chương ${chapterNo}`, `#${videoId}`, savedLabel].filter(Boolean);

  return parts.join(" · ");
}

/**
 * Chip Đã soát hoặc Chưa soát.
 *
 * @param facts - Bản đã soát và bản đang xem; null với video không có editor.
 * @returns "Đã soát" chỉ khi QC soát đúng bản đang xem; null khi không có editor.
 */
export function reviewLabelOf(facts: ReviewedFacts | null): string | null {
  if (facts === null) return null;

  const isReviewed = facts.reviewedAssetId !== undefined && facts.reviewedAssetId === facts.currentAssetId;

  return isReviewed ? REVIEWED_TEXT : UNREVIEWED_TEXT;
}
