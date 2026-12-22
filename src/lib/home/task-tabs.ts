import type { StoryRow } from "@/lib/story-flow/board";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import {
  FRESH_TASK_HOURS, HOURS_PER_DAY, JUST_NOW_TEXT, MINUTES_PER_HOUR, MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE, OLD_TASK_DAYS, OWNER_TAB_BY_STAGE,
  TASK_TAB_HINTS, TASK_TAB_LABELS, TASK_TAB_ORDER,
} from "./constants/home.constant";
import { TaskTab } from "./enums/TaskTab.enum";

/** Một tab loại việc kèm số đếm. */
export interface TaskTabSummary {
  /** Khoá tab. */
  tab: TaskTab;
  /** Tên tab. */
  label: string;
  /** Một dòng gợi ý trách nhiệm. */
  hint: string;
  /** Số việc trong tab. */
  count: number;
  /** Tab có ít nhất một việc gấp. */
  hasUrgent: boolean;
}

/** Tuổi của một dòng việc. */
export interface TaskAge {
  /** Chữ tuổi, vd "3 giờ". */
  text: string;
  /** Cập nhật dưới 24 giờ. */
  isNew: boolean;
  /** Không gấp và cập nhật từ 4 ngày trở lên. */
  isOld: boolean;
}

/**
 * Tab của một dòng việc: việc máy tự làm vào tab Máy, việc cần chủ kênh vào tab theo bước, chương đã đăng không vào tab nào.
 * @param row - dòng việc
 * @returns tab, hoặc null khi chương đã đăng
 */
export function taskTabOf(row: StoryRow): TaskTab | null {
  const { urgency, stage } = row.flow;
  if (urgency === Urgency.Done) {
    return null;
  }

  if (urgency === Urgency.Machine) {
    return TaskTab.Machine;
  }

  return OWNER_TAB_BY_STAGE[stage];
}

/**
 * Dòng việc của một tab, việc gấp xếp đầu, cùng độ gấp giữ thứ tự cũ.
 * @param rows - mọi dòng việc
 * @param tab - tab cần lấy
 * @returns các dòng của tab
 */
export function filterTaskTab(rows: StoryRow[], tab: TaskTab): StoryRow[] {
  const inTab = rows.filter((row) => taskTabOf(row) === tab);
  const urgent = inTab.filter((row) => row.flow.urgency === Urgency.Urgent);
  const others = inTab.filter((row) => row.flow.urgency !== Urgency.Urgent);

  return [...urgent, ...others];
}

/**
 * Bốn tab kèm số đếm và cờ việc gấp.
 * @param rows - mọi dòng việc
 * @returns tab theo thứ tự cố định
 */
export function taskTabs(rows: StoryRow[]): TaskTabSummary[] {
  const toSummary = (tab: TaskTab): TaskTabSummary => {
    const inTab = filterTaskTab(rows, tab);
    const hasUrgent = inTab.some((row) => row.flow.urgency === Urgency.Urgent);

    return { tab, label: TASK_TAB_LABELS[tab], hint: TASK_TAB_HINTS[tab], count: inTab.length, hasUrgent };
  };

  return TASK_TAB_ORDER.map(toSummary);
}

/**
 * Tab mở sẵn: tab đầu có việc gấp, không có thì tab đầu có việc, hết việc thì tab đầu.
 * @param rows - mọi dòng việc
 * @returns khoá tab
 */
export function defaultTaskTab(rows: StoryRow[]): TaskTab {
  const summaries = taskTabs(rows);
  const urgentTab = summaries.find((summary) => summary.hasUrgent);
  const busyTab = summaries.find((summary) => summary.count > 0);
  const picked = urgentTab ?? busyTab;

  return picked?.tab ?? TASK_TAB_ORDER[0];
}

/**
 * Chữ tuổi: phút, giờ hoặc ngày.
 * @param ageMs - tuổi tính bằng mili giây
 * @returns chữ tuổi
 */
function ageText(ageMs: number): string {
  const minutes = Math.floor(ageMs / MS_PER_MINUTE);
  if (minutes < 1) {
    return JUST_NOW_TEXT;
  }

  if (minutes < MINUTES_PER_HOUR) {
    return `${minutes} phút`;
  }

  const hours = Math.floor(ageMs / MS_PER_HOUR);
  if (hours < HOURS_PER_DAY) {
    return `${hours} giờ`;
  }

  const days = Math.floor(ageMs / MS_PER_DAY);
  const dayText = `${days} ngày`;

  return dayText;
}

/**
 * Tuổi của dòng việc: chữ, cờ mới (<24 giờ) và cờ cũ (không gấp, từ 4 ngày).
 * @param row - dòng việc
 * @param now - bây giờ
 * @returns tuổi và hai cờ
 */
export function taskAge(row: Pick<StoryRow, "updatedAt" | "flow">, now: Date): TaskAge {
  const ageMs = Math.max(0, now.getTime() - row.updatedAt.getTime());
  const isNew = ageMs < FRESH_TASK_HOURS * MS_PER_HOUR;
  const isUrgent = row.flow.urgency === Urgency.Urgent;
  const isOld = !isUrgent && ageMs >= OLD_TASK_DAYS * MS_PER_DAY;

  return { text: ageText(ageMs), isNew, isOld };
}
