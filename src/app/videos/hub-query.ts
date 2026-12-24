import { HubKind } from "./enums/HubKind.enum";
import { HubTab } from "./enums/HubTab.enum";

const SEARCH_LIMIT = 80;

const TAB_ENTRIES = Object.values(HubTab).map((tab) => [tab, tab] as const);

const TABS_BY_ID = new Map<string, HubTab>(TAB_ENTRIES);

const KIND_ENTRIES = Object.values(HubKind).map((kind) => [kind, kind] as const);

const KINDS_BY_ID = new Map<string, HubKind>(KIND_ENTRIES);

/** Trang Video đang xem gì. */
export interface HubQuery {
  /** Tab (`loc`). */
  tab: HubTab;
  /** Loại video. */
  kind: HubKind;
  /** Truyện đang lọc. */
  seriesId: number | null;
  /** Chữ tìm. */
  search: string;
  /** Trang của danh sách. */
  page: number;
  /** Đang xem dạng cột. */
  isBoard: boolean;
  /** Video mở ở khung chi tiết. */
  open: number | null;
  /** Đang mở phần gập của truyện đã dừng (`cu=1`). */
  isExpanded: boolean;
}

/** Tham số địa chỉ Next đưa cho trang. */
export type HubSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  const single = Array.isArray(value) ? value[0] : value;

  return single ?? "";
}

function positive(value: string): number | null {
  const parsed = Math.floor(Number(value));
  const isValid = Number.isSafeInteger(parsed) && parsed > 0;

  return isValid ? parsed : null;
}

/**
 * @param params - `loc`, `kind`, `series`, `q`, `page`, `view`, `v`, `cu`
 * @returns bộ lọc đã kẹp về giá trị hợp lệ
 */
export function parseHubQuery(params: HubSearchParams): HubQuery {
  const tab = TABS_BY_ID.get(first(params.loc));
  const kind = KINDS_BY_ID.get(first(params.kind));

  const seriesText = first(params.series);
  const searchText = first(params.q);
  const pageText = first(params.page);
  const openText = first(params.v);
  const seriesId = positive(seriesText);
  const search = searchText.slice(0, SEARCH_LIMIT);
  const page = positive(pageText) ?? 1;
  const open = positive(openText);
  const isBoard = first(params.view) === "board";
  const isExpanded = first(params.cu) === "1";

  return { tab: tab ?? HubTab.Todo, kind: kind ?? HubKind.All, seriesId, search, page, isBoard, open, isExpanded };
}

/**
 * Địa chỉ giữ mọi bộ lọc, chỉ đổi phần truyền vào; trang, khung mở và phần gập về mặc định khi không truyền.
 * @param input - bộ lọc hiện tại và phần muốn đổi
 * @returns đường dẫn `/videos?…`
 */
export function hubHref({ query, change }: { query: HubQuery; change?: Partial<HubQuery> }): string {
  const next: HubQuery = { ...query, page: 1, open: null, isExpanded: false, ...change };
  const entries: [string, string, boolean][] = [
    ["loc", next.tab, next.tab !== HubTab.Todo],
    ["kind", next.kind, next.kind !== HubKind.All],
    ["series", String(next.seriesId), next.seriesId !== null],
    ["q", next.search, Boolean(next.search)],
    ["view", "board", next.isBoard],
    ["page", String(next.page), next.page > 1],
    ["v", String(next.open), next.open !== null],
    ["cu", "1", next.isExpanded],
  ];
  const kept = entries.filter(([, , isKept]) => isKept).map(([key, value]) => [key, value]);
  const text = new URLSearchParams(kept).toString();

  return text ? `/videos?${text}` : "/videos";
}

/**
 * Bộ lọc phím J/K dùng khi mở video; dạng cột không có khung chi tiết nên mở ở danh sách Tất cả.
 * @param input - bộ lọc và trang đang xem
 * @returns phần sau dấu hỏi của địa chỉ
 */
export function keyboardQuery({ query, page }: { query: HubQuery; page: number }): string {
  const change = query.isBoard ? { isBoard: false, tab: HubTab.All, isExpanded: true } : { page, isExpanded: query.isExpanded };
  const [, search = ""] = hubHref({ query, change }).split("?");

  return search;
}

/**
 * @param query - bộ lọc
 * @returns đang thu hẹp theo loại, truyện hoặc chữ tìm
 */
export function isNarrowedQuery(query: HubQuery): boolean {
  return query.kind !== HubKind.All || query.seriesId !== null || Boolean(query.search);
}
