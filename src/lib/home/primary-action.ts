import type { StoryRow } from "@/lib/story-flow/board";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { NEW_STORY_HREF, NEW_STORY_LABEL } from "./constants/home.constant";

/** Nút chính của header trang Hôm nay. */
export interface PrimaryAction {
  /** Chữ trên nút. */
  label: string;
  /** Trang nút mở. */
  href: string;
}

/**
 * Thứ tự việc gấp: quá hạn trước, rồi giờ hẹn sớm hơn (không hẹn xếp sau), rồi cập nhật mới hơn.
 * @param left - dòng trái
 * @param right - dòng phải
 * @returns số âm khi `left` đứng trước
 */
function compareUrgent(left: StoryRow, right: StoryRow): number {
  const overdueDelta = Number(right.flow.isOverdue) - Number(left.flow.isOverdue);
  if (overdueDelta !== 0) {
    return overdueDelta;
  }

  const leftAt = left.flow.publishAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const rightAt = right.flow.publishAt?.getTime() ?? Number.POSITIVE_INFINITY;
  if (leftAt < rightAt) {
    return -1;
  }

  if (leftAt > rightAt) {
    return 1;
  }

  return right.updatedAt.getTime() - left.updatedAt.getTime();
}

/**
 * Nút từ một dòng việc có hành động.
 * @param row - dòng việc có `flow.action`
 * @returns nút chính, nhãn kèm số chương
 */
function actionOf(row: StoryRow): PrimaryAction | null {
  const { action } = row.flow;
  if (!action) {
    return null;
  }

  return { label: `${action.label} · Ch.${row.chapterNo}`, href: action.href };
}

/**
 * Nút chính của trang: việc gấp đáng làm nhất, không có thì việc của bạn đầu tiên, hết việc thì viết truyện mới.
 * @param rows - mọi dòng việc
 * @returns nút chính
 */
export function pickPrimaryAction(rows: StoryRow[]): PrimaryAction {
  const withAction = rows.filter((row) => row.flow.action !== null);
  const urgent = withAction.filter((row) => row.flow.urgency === Urgency.Urgent).sort(compareUrgent);
  const yours = withAction.filter((row) => row.flow.urgency === Urgency.Yours);
  const [first] = [...urgent, ...yours];
  const picked = first ? actionOf(first) : null;

  return picked ?? { label: NEW_STORY_LABEL, href: NEW_STORY_HREF };
}
