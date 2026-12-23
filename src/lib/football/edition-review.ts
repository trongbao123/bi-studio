import { clockVn } from "@/lib/home-schedule";
import type { ChapterPrimaryAction } from "@/lib/story/chapter-page-state";
import { ChapterPrimaryKind } from "@/lib/story/enums/ChapterPrimaryKind.enum";
import { DEADLINE_LABEL, DEADLINE_LOST_TEXT, DEADLINE_PASSED_TEXT, DEADLINE_SECONDS_TEXT } from "./constants/review.constant";
import { vietnamDate } from "./edition";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

/** Phần của một bản tin mà chủ kênh cần khi duyệt. */
export interface FootballReview {
  /** Hạn còn được duyệt và đăng; null khi không còn bản ghi khung. */
  publishBy: Date | null;
  /** Server sẽ từ chối duyệt và đăng. */
  expired: boolean;
  /** Cảnh báo biên tập lưu cùng bản tin. */
  warnings: string[];
  /** Giờ của DB lúc đọc. */
  nowMs: number;
}

function remainingText(remainingMs: number): string {
  const totalMinutes = Math.floor(remainingMs / MS_PER_MINUTE);
  if (totalMinutes < 1) {
    return DEADLINE_SECONDS_TEXT;
  }

  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  const parts = [hours > 0 ? `${hours} giờ` : "", `${minutes} phút`];
  const spoken = parts.filter(Boolean).join(" ");

  return `còn ${spoken}`;
}

/**
 * Dòng hạn đăng: giờ VN, ngày và còn bao lâu.
 * @param review - hạn, trạng thái quá hạn và giờ đọc
 * @returns câu hiện cho chủ kênh
 */
export function describeFootballDeadline({ publishBy, expired, nowMs }: FootballReview): string {
  if (!publishBy) {
    return DEADLINE_LOST_TEXT;
  }

  const [, month, day] = vietnamDate(publishBy.getTime()).split("-");
  const clock = clockVn(publishBy);
  const left = expired ? DEADLINE_PASSED_TEXT : remainingText(publishBy.getTime() - nowMs);

  return `${DEADLINE_LABEL} ${clock} ${day}/${month} · ${left}`;
}

/**
 * Thao tác hàng loạt chỉ hiện khi server nhận mọi video đã chọn.
 * @param selection - video đang chọn và video server từ chối việc này
 * @returns true khi không video nào bị từ chối
 */
export function isBulkAllowed({ selected, blocked }: { selected: readonly number[]; blocked: readonly number[] }): boolean {
  const refused = new Set(blocked);

  return !selected.some((id) => refused.has(id));
}

/**
 * Bỏ nút viết của trang chương với bộ có đường viết riêng.
 * @param choice - nút chính đã chọn và chương có thuộc kênh bóng đá không
 * @returns nút gốc, hoặc không có nút
 */
export function withoutSharedWriting({ action, football }: { action: ChapterPrimaryAction; football: boolean }): ChapterPrimaryAction {
  if (!football || action.kind !== ChapterPrimaryKind.Write) {
    return action;
  }

  return { kind: ChapterPrimaryKind.None, label: "", disabled: true, reason: null, href: null };
}
