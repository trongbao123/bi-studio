import { ACTIVE_CHANNELS } from "@/lib/story-flow/channels";
import type { HubCard } from "@/lib/studio";
import { HUB_PAGE_SIZE, TAB_GROUPS, TODO_PUBLISHED_LIMIT } from "./constants/video-hub.constant";
import { HubGroup } from "./enums/HubGroup.enum";
import { HubTab } from "./enums/HubTab.enum";
import type { HubWaitKind } from "./enums/HubWaitKind.enum";

/** Video đang chờ trình duyệt của chủ kênh. */
export interface HubWait {
  /** Chờ ảnh hay chờ chữ. */
  kind: HubWaitKind;
  /** Số mục đã xong. */
  done: number;
  /** Tổng số mục. */
  total: number;
}

/** Video đã xếp nhóm. */
export interface HubItem {
  /** Thẻ video. */
  video: HubCard;
  /** Khối chứa video. */
  group: HubGroup;
  /** Thuộc kênh đã dừng. */
  isStopped: boolean;
  /** Việc đang chờ trình duyệt. */
  wait: HubWait | null;
}

/** Một khối đã cắt theo trang. */
export interface HubSection {
  /** Khối. */
  group: HubGroup;
  /** Dòng hiện ở trang này. */
  items: HubItem[];
  /** Số ghi ở tiêu đề khối. */
  count: number;
}

/** Danh sách một tab. */
export interface HubList {
  /** Các khối có dòng. */
  sections: HubSection[];
  /** Id theo thứ tự hiện, cho phím J/K. */
  order: number[];
  /** Trang đang xem. */
  page: number;
  /** Số trang. */
  pages: number;
  /** Số video đang gập theo khối. */
  hidden: Record<HubGroup, number>;
  /** Tổng số video theo khối, kể cả phần gập. */
  totals: Record<HubGroup, number>;
}

/** Đầu vào dựng danh sách. */
export interface HubListInput {
  /** Video đã xếp nhóm. */
  items: HubItem[];
  /** Tab đang xem. */
  tab: HubTab;
  /** Trang muốn xem. */
  page: number;
  /** Đang mở phần gập. */
  isExpanded: boolean;
  /** Được gập (không đang tìm, không chọn riêng một truyện). */
  canFold: boolean;
}

const STATUS_GROUPS: Record<HubCard["status"], HubGroup> = {
  queued: HubGroup.Running,
  rendering: HubGroup.Running,
  awaiting_approval: HubGroup.Waiting,
  held: HubGroup.Waiting,
  ready: HubGroup.Ready,
  published: HubGroup.Published,
  failed: HubGroup.Failed,
};

const UNSCHEDULED_LAST = Number.MAX_SAFE_INTEGER;

const publishTime = (value: string | null) => (value ? Date.parse(value) : null);

const newestFirst = ({ video }: HubItem) => [-video.id];

const soonestFirst = ({ video }: HubItem) => [publishTime(video.publishAt) ?? UNSCHEDULED_LAST, -video.id];

const GROUP_SORT_KEYS: Record<HubGroup, (item: HubItem) => number[]> = {
  [HubGroup.Waiting]: (item) => [-Number(item.video.isAutopilot), ...soonestFirst(item)],
  [HubGroup.Running]: soonestFirst,
  [HubGroup.Ready]: newestFirst,
  [HubGroup.Published]: (item) => [-(publishTime(item.video.publishAt) ?? 0), ...newestFirst(item)],
  [HubGroup.Failed]: newestFirst,
};

function compareKeys({ left, right }: { left: number[]; right: number[] }): number {
  const differences = left.map((key, index) => key - (right[index] ?? 0));

  return differences.find((difference) => difference !== 0) ?? 0;
}

function toItem({ video, waits }: { video: HubCard; waits: ReadonlyMap<number, HubWait> }): HubItem {
  const base = STATUS_GROUPS[video.status];
  const wait = base === HubGroup.Running ? (waits.get(video.id) ?? null) : null;
  const group = wait ? HubGroup.Waiting : base;
  const isStopped = !ACTIVE_CHANNELS.includes(video.channel);

  return { video, group, isStopped, wait };
}

/**
 * @param input - thẻ video và việc chờ trình duyệt
 * @returns video đã xếp nhóm, đúng thứ tự trong khối
 */
export function toHubItems({ cards, waits }: { cards: HubCard[]; waits: ReadonlyMap<number, HubWait> }): HubItem[] {
  const items = cards.map((video) => toItem({ video, waits }));

  const keyed = items.map((item) => ({ item, keys: GROUP_SORT_KEYS[item.group](item) }));
  const ordered = keyed.toSorted((a, b) => a.item.group.localeCompare(b.item.group) || compareKeys({ left: a.keys, right: b.keys }));

  return ordered.map(({ item }) => item);
}

function countGroups(items: HubItem[]): Record<HubGroup, number> {
  const counts = { [HubGroup.Waiting]: 0, [HubGroup.Running]: 0, [HubGroup.Ready]: 0, [HubGroup.Published]: 0, [HubGroup.Failed]: 0 };
  for (const item of items) {
    counts[item.group] += 1;
  }

  return counts;
}

/**
 * @param items - video đã xếp nhóm
 * @returns số ghi trên từng tab; tab Cần làm không ghi số
 */
export function countTabs(items: HubItem[]): Record<HubTab, number> {
  const groups = countGroups(items);

  return {
    [HubTab.Todo]: 0,
    [HubTab.Review]: groups[HubGroup.Waiting],
    [HubTab.Running]: groups[HubGroup.Running],
    [HubTab.Ready]: groups[HubGroup.Ready],
    [HubTab.Published]: groups[HubGroup.Published],
    [HubTab.Failed]: groups[HubGroup.Failed],
    [HubTab.All]: items.length,
  };
}

/** Một truyện trong bộ lọc. */
export interface HubSeriesFacet {
  /** Bộ truyện. */
  id: number;
  /** Tên truyện. */
  title: string;
  /** Số video. */
  count: number;
  /** Thuộc kênh đã dừng. */
  isStopped: boolean;
}

/**
 * @param items - mọi video của kênh đang xem
 * @returns truyện có video, nhiều video nhất trước
 */
export function seriesFacets(items: HubItem[]): HubSeriesFacet[] {
  const facets = new Map<number, HubSeriesFacet>();
  for (const { video, isStopped } of items) {
    const facet = facets.get(video.seriesId) ?? { id: video.seriesId, title: video.seriesTitle, count: 0, isStopped };
    facet.count += 1;
    facets.set(video.seriesId, facet);
  }

  return [...facets.values()].sort((a, b) => b.count - a.count);
}

/**
 * @param input - video, tab, trang và trạng thái gập
 * @returns khối, thứ tự dòng, số trang, số video gập
 */
export function buildHubList({ items, tab, page, isExpanded, canFold }: HubListInput): HubList {
  const groups = TAB_GROUPS[tab];
  const inTab = items.filter((item) => groups.includes(item.group));
  const isHidden = (item: HubItem) => canFold && !isExpanded && item.isStopped;
  const shown = inTab.filter((item) => !isHidden(item));
  const folded = items.filter(isHidden);
  const hidden = countGroups(folded);
  const totals = countGroups(items);
  const isTodo = tab === HubTab.Todo;
  const limitOf = (group: HubGroup) => (isTodo && group === HubGroup.Published ? TODO_PUBLISHED_LIMIT : shown.length);
  const ordered = groups.flatMap((group) => shown.filter((item) => item.group === group).slice(0, limitOf(group)));
  const pages = isTodo ? 1 : Math.max(1, Math.ceil(ordered.length / HUB_PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * HUB_PAGE_SIZE;
  const onPage = isTodo ? ordered : ordered.slice(start, start + HUB_PAGE_SIZE);
  const shownCounts = countGroups(shown);
  const countOf = (group: HubGroup) => (isTodo && group === HubGroup.Published ? totals[group] : shownCounts[group]);
  const sections = groups
    .map((group) => ({ group, items: onPage.filter((item) => item.group === group), count: countOf(group) }))
    .filter((section) => section.items.length > 0);
  const order = onPage.map((item) => item.video.id);

  return { sections, order, page: current, pages, hidden, totals };
}

/** Những lời báo cần hiện quanh danh sách. */
export interface HubListState {
  /** Không tìm thấy video nào. */
  isEmpty: boolean;
  /** Không còn gì chờ chủ kênh. */
  isIdle: boolean;
  /** Khối không có dòng nào vì mọi video đang gập. */
  foldedGroups: HubGroup[];
}

/**
 * @param input - danh sách đã cắt, video khớp bộ lọc, tab và có đang thu hẹp không
 * @returns lời báo cần hiện
 */
export function describeListState({ list, items, tab, isNarrowed }: { list: HubList; items: HubItem[]; tab: HubTab; isNarrowed: boolean }): HubListState {
  const isTodo = tab === HubTab.Todo;
  const groups = TAB_GROUPS[tab];
  const hasRows = (group: HubGroup) => list.sections.some((section) => section.group === group);
  const isCounted = (group: HubGroup) => isTodo && group === HubGroup.Ready;
  const foldedGroups = groups.filter((group) => list.hidden[group] > 0 && !hasRows(group) && !isCounted(group));
  const matched = isTodo ? items : items.filter((item) => groups.includes(item.group));
  const isEmpty = matched.length === 0;
  const isIdle = isTodo && !isNarrowed && !isEmpty && list.totals[HubGroup.Waiting] === 0;

  return { isEmpty, isIdle, foldedGroups };
}
