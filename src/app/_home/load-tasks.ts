import { chapterDoctorScores, reviewScores } from "@/lib/home-queries";
import { greetingOf } from "@/lib/home/greeting";
import { pickPrimaryAction, type PrimaryAction } from "@/lib/home/primary-action";
import { buildTaskRow, type TaskRowModel, type TaskScores } from "@/lib/home/task-row-model";
import { defaultTaskTab, filterTaskTab, taskTabs, type TaskTabSummary } from "@/lib/home/task-tabs";
import type { TaskTab } from "@/lib/home/enums/TaskTab.enum";
import type { StoryRow } from "@/lib/story-flow/board";
import { MAX_VISIBLE_TASKS, TASK_TAB_ORDER } from "@/lib/home/constants/home.constant";
import { describeTodaySummary, groupTodayRows } from "@/lib/story-flow/today";
import { loadAllRows, loadHomeScope } from "@/lib/home/read/home-reads";

/** Lời chào, ngày, tóm tắt và nút chính của header. */
export interface HomeHeader {
  /** Lời chào theo giờ. */
  greeting: string;
  /** Ngày hôm nay, vd "Thứ Hai, 21/12". */
  dateText: string;
  /** Câu tóm tắt số việc. */
  summary: string;
  /** Nút chính. */
  primary: PrimaryAction;
}

/** Khối việc cần bạn: tab, dòng của từng tab và tab mở sẵn. */
export interface HomeTasks {
  /** Bốn tab kèm số đếm. */
  tabs: TaskTabSummary[];
  /** Tab mở sẵn. */
  defaultTab: TaskTab;
  /** Tối đa 5 dòng cho mỗi tab. */
  rowsByTab: Record<TaskTab, TaskRowModel[]>;
  /** Tổng số dòng của mỗi tab. */
  totalByTab: Record<TaskTab, number>;
  /** Kênh đang lọc; null = cả hai. */
  channelFilter: string | null;
  /** Tên hiển thị của kênh đang lọc; null khi không lọc. */
  channelFilterName: string | null;
}

/** Cách hiện ngày hôm nay: thứ, ngày/tháng theo giờ Việt Nam. */
const TODAY_FORMAT: Intl.DateTimeFormatOptions = { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" };

/**
 * Các dòng việc trong phạm vi kênh đang xem.
 * @returns dòng việc đã lọc theo cookie kênh
 */
async function rowsInScope(): Promise<StoryRow[]> {
  const [rows, scope] = await Promise.all([loadAllRows(), loadHomeScope()]);
  const channels = new Set(scope.channels);

  return rows.filter((row) => channels.has(row.channel));
}

/**
 * Header của trang: lời chào, ngày, tóm tắt và nút chính.
 * @param now - bây giờ
 * @returns dữ liệu header
 */
export async function loadHomeHeader(now: Date): Promise<HomeHeader> {
  const rows = await rowsInScope();
  const groups = groupTodayRows(rows);
  const dateText = now.toLocaleDateString("vi-VN", TODAY_FORMAT);
  const summary = describeTodaySummary(groups);

  const greeting = greetingOf(now);
  const primary = pickPrimaryAction(rows);

  return { greeting, dateText, summary, primary };
}

/**
 * Điểm của các dòng sẽ hiện: Doctor và dàn ý theo chương, QC theo video.
 * @param rows - dòng sẽ hiện
 * @returns điểm theo chương
 */
async function loadScores(rows: StoryRow[]): Promise<Map<number, TaskScores>> {
  const videoIds = rows.flatMap((row) => (row.videoId === null ? [] : [row.videoId]));
  const chapterIds = rows.map((row) => row.chapterId);
  const [doctorByChapter, qcByVideo] = await Promise.all([chapterDoctorScores(chapterIds), reviewScores(videoIds)]);
  const toEntry = (row: StoryRow): [number, TaskScores] => {
    const doctor = doctorByChapter.get(row.chapterId);
    const qc = row.videoId === null ? null : (qcByVideo.get(row.videoId)?.qc ?? null);
    const scores: TaskScores = { doctor: doctor?.doctor ?? null, outline: doctor?.outline ?? null, qc };

    return [row.chapterId, scores];
  };
  const entries = rows.map(toEntry);

  return new Map(entries);
}

/**
 * Khối việc cần bạn: bốn tab, mỗi tab tối đa 5 dòng đã tính xong.
 * @param now - bây giờ
 * @returns dữ liệu khối việc
 */
export async function loadHomeTasks(now: Date): Promise<HomeTasks> {
  const [rows, scope] = await Promise.all([rowsInScope(), loadHomeScope()]);
  const visibleByTab = TASK_TAB_ORDER.map((tab) => [tab, filterTaskTab(rows, tab).slice(0, MAX_VISIBLE_TASKS)] as const);
  const shownRows = visibleByTab.flatMap(([, tabRows]) => tabRows);
  const scores = await loadScores(shownRows);
  const noScores: TaskScores = { doctor: null, outline: null, qc: null };
  const modelOf = (row: StoryRow) => buildTaskRow(row, scores.get(row.chapterId) ?? noScores, now);
  const tabs = taskTabs(rows);
  const modelEntries = visibleByTab.map(([tab, tabRows]) => [tab, tabRows.map(modelOf)] as const);
  const totalEntries = tabs.map((summary) => [summary.tab, summary.count] as const);
  const rowsByTab = Object.fromEntries(modelEntries) as Record<TaskTab, TaskRowModel[]>;
  const totalByTab = Object.fromEntries(totalEntries) as Record<TaskTab, number>;
  const defaultTab = defaultTaskTab(rows);

  const channelFilterName = scope.options.find((option) => option.key === scope.channel)?.name ?? null;

  return { tabs, defaultTab, rowsByTab, totalByTab, channelFilter: scope.channel, channelFilterName };
}
