import { BoardParam } from "./enums/BoardParam.enum";
import { BoardView } from "./enums/BoardView.enum";

/** Bộ lọc chương của trang bộ truyện, đọc từ địa chỉ. */
export interface BoardQuery {
  /** Kiểu xem. */
  view: BoardView;
  /** Chỉ chương cần chủ kênh làm. */
  onlyMine: boolean;
  /** Từ khoá tên chương (đã cắt khoảng trắng). */
  search: string;
}

/** Tham số địa chỉ của trang bộ truyện. */
interface RawBoardParams {
  /** Kiểu xem. */
  view?: string | string[];
  /** Cờ chỉ việc cần tôi. */
  mine?: string | string[];
  /** Từ khoá. */
  q?: string | string[];
}

/** Giá trị cờ bật trên địa chỉ. */
const FLAG_ON = "1";

/**
 * Giá trị đầu tiên của một tham số.
 * @param value - tham số thô
 * @returns chuỗi, rỗng khi vắng
 */
function firstOf(value: string | string[] | undefined): string {
  const first = Array.isArray(value) ? value[0] : value;

  return first ?? "";
}

/**
 * Đọc bộ lọc chương từ địa chỉ; giá trị lạ về mặc định.
 * @param raw - tham số địa chỉ
 * @returns bộ lọc
 */
export function parseBoardQuery(raw: RawBoardParams): BoardQuery {
  const view = firstOf(raw.view) === BoardView.Table ? BoardView.Table : BoardView.Kanban;

  return { view, onlyMine: firstOf(raw.mine) === FLAG_ON, search: firstOf(raw.q).trim() };
}

/**
 * Địa chỉ trang bộ truyện với bộ lọc cộng phần đổi; tham số mặc định bị bỏ.
 * @param seriesId - bộ truyện
 * @param query - bộ lọc hiện tại
 * @param patch - phần đổi
 * @returns đường dẫn
 */
export function boardHref(seriesId: number, query: BoardQuery, patch: Partial<BoardQuery>): string {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.view === BoardView.Table) {
    params.set(BoardParam.View, next.view);
  }
  if (next.onlyMine) {
    params.set(BoardParam.Mine, FLAG_ON);
  }
  if (next.search) {
    params.set(BoardParam.Search, next.search);
  }
  const queryString = params.toString();

  return queryString ? `/series/${seriesId}?${queryString}` : `/series/${seriesId}`;
}
