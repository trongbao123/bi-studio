/** Bộ lọc trên địa chỉ trang Video. Thuần. */
import { HubKind } from "./enums/HubKind.enum";
import { HubTab } from "./enums/HubTab.enum";

/** Số ký tự tối đa của ô tìm. */
const SEARCH_LIMIT = 80;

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

/**
 * @param value - tham số thô
 * @returns giá trị đầu tiên, rỗng khi vắng
 */
function first(value: string | string[] | undefined): string {
  const single = Array.isArray(value) ? value[0] : value;

  return single ?? "";
}

/**
 * @param value - tham số thô
 * @returns số nguyên dương, null khi sai
 */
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
  const tab = Object.values(HubTab).find((value) => value === first(params.loc));
  const kind = Object.values(HubKind).find((value) => value === first(params.kind));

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
 * @param query - bộ lọc hiện tại
 * @param change - phần muốn đổi
 * @returns đường dẫn `/videos?…`
 */
export function hubHref(query: HubQuery, change: Partial<HubQuery>): string {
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
