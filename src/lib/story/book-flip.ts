import { pageLocation, type PageLocation } from "./chapter-book";
import { BookFrameRole } from "./enums/BookFrameRole.enum";

/** Đầu vào tra nguồn chữ của một trang toàn cục. */
export interface PageSourceInput {
  /** Trang toàn cục đầu của từng đoạn. */
  starts: readonly number[];
  /** Số trang của từng đoạn. */
  pagesPerChunk: readonly number[];
  /** Tổng số trang của sách. */
  total: number;
  /** Trang toàn cục cần tra. */
  page: number;
}

/** Đầu vào xác định các đoạn nằm trong một cặp trang. */
export interface SpreadInput {
  /** Trang toàn cục đầu của từng đoạn. */
  starts: readonly number[];
  /** Tổng số trang của sách. */
  total: number;
  /** Trang đầu của cặp. */
  index: number;
  /** Số trang hiện cùng lúc. */
  perView: number;
}

/** Đầu vào liệt kê trang tham gia một lượt lật. */
export interface FlipPagesInput {
  /** Trang đầu hiện tại. */
  index: number;
  /** Trang đầu sau khi lật. */
  target: number;
  /** Số trang hiện cùng lúc. */
  perView: number;
}

/**
 * Nguồn chữ của một trang: đoạn dàn trang và trang trong đoạn; null khi trang trống (ngoài sách hoặc ngoài số trang đo của đoạn).
 * @param lookup - Vị trí đoạn, số trang từng đoạn, tổng trang và trang cần tra.
 * @returns Nguồn chữ, null khi trống.
 */
export function pageSource(lookup: PageSourceInput): PageLocation | null {
  const { starts, pagesPerChunk, total, page } = lookup;
  const outside = page < 0 || page >= total;
  if (outside) {
    return null;
  }

  const location = pageLocation(starts, total, page);
  const pagesOfChunk = pagesPerChunk[location.chunk] ?? 0;
  const pastChunk = location.local >= pagesOfChunk;

  return pastChunk ? null : location;
}

/**
 * Các đoạn dàn trang có mặt trong một cặp trang, theo thứ tự tăng; cặp vắt qua ranh đoạn có hai đoạn.
 * @param spread - Vị trí đoạn, tổng trang, trang đầu cặp và số trang hiện cùng lúc.
 * @returns Chỉ số các đoạn.
 */
export function spreadChunks(spread: SpreadInput): number[] {
  const { starts, total, index, perView } = spread;
  const lastPage = index + perView - 1;
  const first = pageLocation(starts, total, index).chunk;
  const last = pageLocation(starts, total, lastPage).chunk;
  const chunks = [first];

  if (last !== first) {
    chunks.push(last);
  }

  return chunks;
}

/**
 * Đoạn kề ngay trước và sau các đoạn của cặp đang hiện: dựng sẵn (ẩn) để lật tới chúng không phải dựng giữa lúc chạy hoạt ảnh.
 * @param spread - Vị trí đoạn, tổng trang, trang đầu cặp và số trang hiện cùng lúc.
 * @returns Chỉ số các đoạn kề, theo thứ tự tăng.
 */
export function spareChunks(spread: SpreadInput): number[] {
  const shown = spreadChunks(spread);
  const before = shown[0] - 1;
  const after = (shown.at(-1) ?? 0) + 1;
  const chunkCount = spread.starts.length;
  const candidates = [before, after];

  return candidates.filter((chunk) => chunk >= 0 && chunk < chunkCount);
}

/**
 * Các trang cần dựng mặt trước khi lật: cặp hiện tại rồi cặp đích.
 * @param input - Trang đầu hiện tại, trang đầu đích và số trang hiện cùng lúc.
 * @returns Danh sách trang toàn cục theo thứ tự dựng.
 */
export function flipPages(input: FlipPagesInput): number[] {
  const { index, target, perView } = input;
  const span = Array.from({ length: perView }, (_unused, offset) => offset);
  const current = span.map((offset) => index + offset);
  const wanted = span.map((offset) => target + offset);

  return [...current, ...wanted];
}

/**
 * Vai của dòng cột chữ một đoạn so với các đoạn đang hiện.
 * @param chunk - Đoạn cần xét.
 * @param shown - Các đoạn của cặp đang hiện (xem `spreadChunks`).
 * @returns Đoạn chính, đoạn đuôi hay đoạn dựng sẵn.
 */
export function frameRole(chunk: number, shown: readonly number[]): BookFrameRole {
  if (chunk === shown[0]) {
    return BookFrameRole.Primary;
  }

  return chunk === shown[1] ? BookFrameRole.Tail : BookFrameRole.Spare;
}
