import type { StoryRow } from "@/lib/story-flow/board";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import type { StoryFlow } from "@/lib/story-flow/flow";
import { describeDeadline, type DeadlineLabel } from "@/lib/story-flow/today";
import { COMBINING_MARKS, D_STROKE, FLAG_ON, MINE_URGENCIES, STORIES_PATH } from "./constants/stories.constant";
import { tabOf } from "./shelf-view";
import { RowGroup } from "./enums/RowGroup.enum";
import { StoriesParam } from "./enums/StoriesParam.enum";
import { ShelfFilter } from "./enums/ShelfFilter.enum";
import { StoriesView } from "./enums/StoriesView.enum";
import { StoryTab } from "./enums/StoryTab.enum";

/** Bộ lọc của trang Truyện, đọc từ địa chỉ. */
export interface StoriesQuery {
  /** Một kênh đang chạy; null = cả hai. */
  channel: string | null;
  /** Tab bảng chương. */
  tab: StoryTab;
  /** Kiểu xem: kệ hoặc bảng. */
  view: StoriesView;
  /** Chip lọc của Kệ. */
  shelf: ShelfFilter;
  /** Từ khoá tên chương (đã cắt khoảng trắng). */
  search: string;
  /** Xem các kênh đã dừng. */
  paused: boolean;
}

/** Tham số địa chỉ thô của Next. */
type RawParams = Record<string, string | string[] | undefined>;

/**
 * Giá trị đầu tiên của một tham số địa chỉ.
 * @param raw - tham số thô
 * @param key - tên tham số
 * @returns chuỗi, rỗng khi vắng
 */
function firstValue(raw: RawParams, key: StoriesParam): string {
  const value = raw[key];
  const first = Array.isArray(value) ? value[0] : value;

  return first ?? "";
}

/**
 * Giá trị enum khớp chuỗi, không khớp thì dùng mặc định.
 * @param enumObject - enum chuỗi
 * @param value - chuỗi đọc từ địa chỉ
 * @param fallback - giá trị mặc định
 * @returns giá trị enum
 */
function enumValueOr<T extends string>(enumObject: Record<string, T>, value: string, fallback: T): T {
  const match = Object.values(enumObject).find((item) => item === value);

  return match ?? fallback;
}

/**
 * Đọc bộ lọc từ địa chỉ; kênh lạ hoặc đang xem kênh dừng thì bỏ lọc kênh.
 * @param raw - tham số địa chỉ
 * @param activeChannels - các kênh đang chạy
 * @returns bộ lọc
 */
export function parseStoriesQuery(raw: RawParams, activeChannels: readonly string[]): StoriesQuery {
  const paused = firstValue(raw, StoriesParam.Paused) === FLAG_ON;
  const channelValue = firstValue(raw, StoriesParam.Channel);
  const isKnownChannel = !paused && activeChannels.includes(channelValue);
  const channel = isKnownChannel ? channelValue : null;
  const tab = enumValueOr(StoryTab, firstValue(raw, StoriesParam.Tab), StoryTab.Mine);
  const view = enumValueOr(StoriesView, firstValue(raw, StoriesParam.View), StoriesView.Shelf);
  const shelf = enumValueOr(ShelfFilter, firstValue(raw, StoriesParam.Shelf), ShelfFilter.All);
  const search = firstValue(raw, StoriesParam.Search).trim();

  return { channel, tab, view, shelf, search, paused };
}

/**
 * Chuỗi so khớp: thường hoá, bỏ dấu.
 * @param text - chuỗi gốc
 * @returns chuỗi không dấu chữ thường
 */
function foldText(text: string): string {
  const withoutMarks = text.normalize("NFD").replace(COMBINING_MARKS, "");
  const lower = withoutMarks.toLowerCase();

  return lower.replace(D_STROKE, "d");
}

/**
 * Chương này cần chủ kênh làm.
 * @param row - hàng bảng
 * @returns true khi gấp hoặc đến lượt chủ kênh
 */
function isMine(row: StoryRow): boolean {
  return MINE_URGENCIES.includes(row.flow.urgency);
}

/**
 * Lọc hàng theo kênh, "chỉ việc cần tôi" và tên chương.
 * @param rows - mọi hàng đang xem
 * @param query - bộ lọc
 * @returns hàng còn lại, giữ thứ tự
 */
export function filterRows(rows: StoryRow[], query: StoriesQuery): StoryRow[] {
  const needle = foldText(query.search);
  const matches = (row: StoryRow): boolean => {
    const isChannelMatch = !query.channel || row.channel === query.channel;
    const isOwnerMatch = query.tab === StoryTab.All || tabOf(row) === query.tab;
    const isTitleMatch = !needle || foldText(row.title).includes(needle);

    return isChannelMatch && isOwnerMatch && isTitleMatch;
  };

  return rows.filter(matches);
}

/**
 * Nhóm của một hàng.
 * @param row - hàng bảng
 * @returns nhóm hiển thị
 */
function groupOf(row: StoryRow): RowGroup {
  if (isMine(row)) {
    return RowGroup.Mine;
  }

  return row.flow.urgency === Urgency.Done ? RowGroup.Done : RowGroup.Machine;
}

/**
 * Chia hàng thành ba nhóm, giữ thứ tự.
 * @param rows - hàng đã lọc
 * @returns hàng theo nhóm
 */
export function groupRows(rows: StoryRow[]): Record<RowGroup, StoryRow[]> {
  const grouped: Record<RowGroup, StoryRow[]> = { [RowGroup.Mine]: [], [RowGroup.Machine]: [], [RowGroup.Done]: [] };
  for (const row of rows) {
    grouped[groupOf(row)].push(row);
  }

  return grouped;
}

/**
 * Số chương cần chủ kênh làm theo kênh.
 * @param rows - mọi hàng đang xem (chưa lọc kênh)
 * @returns map kênh → số việc
 */
export function countNeedsByChannel(rows: StoryRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows.filter(isMine)) {
    counts.set(row.channel, (counts.get(row.channel) ?? 0) + 1);
  }

  return counts;
}

/**
 * Địa chỉ trang Truyện với bộ lọc hiện tại cộng phần đổi; tham số rỗng bị bỏ.
 * @param query - bộ lọc hiện tại
 * @param patch - phần cần đổi
 * @returns đường dẫn
 */
export function storiesHref(query: StoriesQuery, patch: Partial<StoriesQuery>): string {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.channel) {
    params.set(StoriesParam.Channel, next.channel);
  }
  if (next.tab !== StoryTab.Mine) {
    params.set(StoriesParam.Tab, next.tab);
  }
  if (next.view !== StoriesView.Shelf) {
    params.set(StoriesParam.View, next.view);
  }
  if (next.shelf !== ShelfFilter.All) {
    params.set(StoriesParam.Shelf, next.shelf);
  }
  if (next.search) {
    params.set(StoriesParam.Search, next.search);
  }
  if (next.paused) {
    params.set(StoriesParam.Paused, FLAG_ON);
  }
  const queryString = params.toString();

  return queryString ? `${STORIES_PATH}?${queryString}` : STORIES_PATH;
}

/**
 * Hạn đăng dưới tên chương, cùng chữ với trang Hôm nay; null khi chưa hẹn giờ hoặc đã đăng.
 * @param flow - vòng đời của chương
 * @param now - bây giờ
 * @returns chữ hạn và cờ quá hẹn, hoặc null
 */
export function describeRowDeadline(flow: StoryFlow, now: Date): DeadlineLabel | null {
  if (!flow.publishAt || flow.urgency === Urgency.Done) {
    return null;
  }

  return describeDeadline(flow, now);
}
