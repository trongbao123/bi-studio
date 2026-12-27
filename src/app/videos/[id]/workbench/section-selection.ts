/** Ô đoạn tối thiểu để chọn clip. */
export interface SelectableSection {
  /** Chỉ số đoạn, từ 0. */
  index: number;
  /** Đường phát clip, null khi chưa xem được. */
  url: string | null;
}

/** Đoạn đang nằm trong trình phát. */
export interface SectionSelection {
  /** Chỉ số đoạn. */
  index: number;
  /** Đường phát đã chốt. */
  url: string;
}

/** Dữ kiện giữ hoặc đổi đoạn đang xem sau một lần làm mới. */
export interface SelectionFacts {
  /** Các ô đoạn mới nhất. */
  cells: readonly SelectableSection[];
  /** Đoạn đang xem. */
  current: SectionSelection | null;
  /** Người dùng đã phát hoặc đã bấm ô. */
  hasInteracted: boolean;
  /** Trình phát đang chạy. */
  isPlaying: boolean;
}

/**
 * Đoạn xem được mới nhất.
 *
 * @param cells - Các ô đoạn.
 * @returns Chỉ số, null khi chưa đoạn nào xem được.
 */
export function latestViewableSection(cells: readonly SelectableSection[]): number | null {
  return cells.findLast((cell) => cell.url !== null)?.index ?? null;
}

/**
 * Chọn đoạn cho trình phát sau khi dữ liệu đổi: đang phát thì không đổi, chưa đụng gì thì theo đoạn mới nhất.
 *
 * @param facts - Ô mới, đoạn đang xem và thao tác của người dùng.
 * @returns Đoạn cần phát, null khi chưa có gì xem được.
 */
export function keepSectionSelection({ cells, current, hasInteracted, isPlaying }: SelectionFacts): SectionSelection | null {
  if (current && isPlaying) return current;

  const isKept = current !== null && hasInteracted && cells.some((cell) => cell.index === current.index && cell.url !== null);
  if (isKept) return current;

  const index = latestViewableSection(cells);
  const url = cells.find((cell) => cell.index === index)?.url;

  return index === null || !url ? null : { index, url };
}
