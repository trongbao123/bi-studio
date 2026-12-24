/** Nhóm, đếm, gập truyện đã dừng và phân trang danh sách video. Thuần. */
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

/** Khối ứng với trạng thái video khi không chờ trình duyệt. */
const STATUS_GROUPS: Record<HubCard["status"], HubGroup> = {
  queued: HubGroup.Running,
  rendering: HubGroup.Running,
  awaiting_approval: HubGroup.Waiting,
  held: HubGroup.Waiting,
  ready: HubGroup.Ready,
  published: HubGroup.Published,
  failed: HubGroup.Failed,
};

/**
 * @param value - giờ ISO
 * @param fallback - số dùng khi chưa có giờ
 * @returns mốc thời gian để sắp xếp
 */
function timeOf(value: string | null, fallback: number): number {
  return value ? Date.parse(value) : fallback;
}

/** Thứ tự trong khối: chờ bạn và đang dựng theo giờ hẹn gần nhất, đã đăng theo ngày mới nhất, còn lại video mới trước. */
const GROUP_ORDER: Record<HubGroup, (a: HubItem, b: HubItem) => number> = {
  [HubGroup.Waiting]: (a, b) => Number(b.video.isAutopilot) - Number(a.video.isAutopilot) || timeOf(a.video.publishAt, Number.MAX_SAFE_INTEGER) - timeOf(b.video.publishAt, Number.MAX_SAFE_INTEGER) || b.video.id - a.video.id,
  [HubGroup.Running]: (a, b) => timeOf(a.video.publishAt, Number.MAX_SAFE_INTEGER) - timeOf(b.video.publishAt, Number.MAX_SAFE_INTEGER) || b.video.id - a.video.id,
  [HubGroup.Ready]: (a, b) => b.video.id - a.video.id,
  [HubGroup.Published]: (a, b) => timeOf(b.video.publishAt, 0) - timeOf(a.video.publishAt, 0) || b.video.id - a.video.id,
  [HubGroup.Failed]: (a, b) => b.video.id - a.video.id,
};

/**
 * @param video - thẻ video
 * @param waits - việc chờ trình duyệt theo video
 * @returns video đã xếp nhóm
 */
function toItem(video: HubCard, waits: ReadonlyMap<number, HubWait>): HubItem {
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
  const items = cards.map((video) => toItem(video, waits));

  return items.sort((a, b) => (a.group === b.group ? GROUP_ORDER[a.group](a, b) : a.group.localeCompare(b.group)));
}

/**
 * @param items - video đã xếp nhóm
 * @returns số video theo khối
 */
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
  const limitOf = (group: HubGroup) => (isTodo && group === HubGroup.Published ? TODO_PUBLISHED_LIMIT : undefined);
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
