/** Đường dẫn và tab đang mở. */
export interface FullBleedRouteQuery {
  /** Đường dẫn của trang. */
  path: string;
  /** Giá trị `?tab=`, null khi không có. */
  tab: string | null;
}

/** Đường dẫn của xưởng phim: `/videos/<id>` hoặc màn xưởng cũ `/videos/<id>/edit`. */
const WORKBENCH_PATH = /^\/videos\/\d+(?:\/edit)?\/?$/u;

/**
 * Cho biết trang là xưởng phim, vẽ kín cả màn hình mà không bọc khung Studio.
 *
 * @param query - Đường dẫn và `?tab=` của trang.
 * @returns `true` khi là xưởng; tab Nâng cao và Đoàn phim vẫn dùng khung Studio.
 */
export function isFullBleedRoute({ path, tab }: FullBleedRouteQuery): boolean {
  return WORKBENCH_PATH.test(path) && tab === null;
}
