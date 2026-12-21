/** Đường dẫn và tab đang mở. */
export interface FullBleedRouteQuery {
  /** Đường dẫn của trang. */
  path: string;
  /** Giá trị `?tab=`, null khi không có. */
  tab: string | null;
}

/** Các tab của trang video dùng khung Studio thay vì xưởng. */
const FULL_PAGE_TABS: ReadonlySet<string> = new Set(["advanced", "crew"]);

/** Đường dẫn của xưởng phim: `/videos/<id>`; `/videos/<id>/edit` đã chuyển hướng về đây. */
const WORKBENCH_PATH = /^\/videos\/\d+\/?$/u;

/**
 * Cho biết đường dẫn có thể là xưởng phim (cần xét thêm `?tab=`).
 *
 * @param path - Đường dẫn của trang.
 * @returns `true` với `/videos/<id>`.
 */
export function isWorkbenchPath(path: string): boolean {
  return WORKBENCH_PATH.test(path);
}

/**
 * Cho biết trang là xưởng phim, vẽ kín cả màn hình mà không bọc khung Studio.
 *
 * @param query - Đường dẫn và `?tab=` của trang.
 * @returns `true` khi là xưởng; tab Nâng cao và Đoàn phim vẫn dùng khung Studio.
 */
export function isFullBleedRoute({ path, tab }: FullBleedRouteQuery): boolean {
  return isWorkbenchPath(path) && (tab === null || !FULL_PAGE_TABS.has(tab));
}

/** Tham số query chọn tab phụ của trang video (`?tab=advanced|crew`). */
export const VIDEO_TAB_PARAM = "tab";
