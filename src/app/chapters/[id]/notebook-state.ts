import type { BlockGroup } from "./held-blocks";

/** Đầu vào chọn hồi mở sẵn. */
interface InitialOpenInput {
  /** Các hồi của kịch bản. */
  groups: readonly BlockGroup[];
  /** Vị trí các khối có cảnh báo. */
  warningBlocks: readonly number[];
  /** Có cảnh báo chung chưa gắn vào khối nào (vd tuổi người kể). */
  hasGlobalIssues: boolean;
}

/**
 * Các hồi mở sẵn: hồi có khối cảnh báo; thêm hồi đầu khi có cảnh báo chung hoặc khi không hồi nào có cảnh báo.
 *
 * @param scope - Hồi, khối cảnh báo và cờ cảnh báo chung.
 * @returns Số hồi mở sẵn, tăng dần.
 */
export function initialOpenActs({ groups, warningBlocks, hasGlobalIssues }: InitialOpenInput): number[] {
  const warned = groups.filter((group) => group.blockIndexes.some((index) => warningBlocks.includes(index))).map((group) => group.act);
  const first = groups.at(0);
  const needsFirst = first !== undefined && (hasGlobalIssues || warned.length === 0);
  const opened = needsFirst ? [first.act, ...warned] : warned;

  const unique = [...new Set(opened)];

  return unique.sort((left, right) => left - right);
}

/**
 * Đảo trạng thái gập/mở của một hồi.
 *
 * @param open - Các hồi đang mở.
 * @param act - Hồi cần đảo.
 * @returns Danh sách hồi mở mới.
 */
export function toggleAct(open: readonly number[], act: number): number[] {
  if (open.includes(act)) {
    return open.filter((value) => value !== act);
  }

  return [...open, act].sort((left, right) => left - right);
}

/**
 * Mở tất cả các hồi.
 *
 * @param groups - Các hồi của kịch bản.
 * @returns Số hồi của mọi nhóm.
 */
export function openAllActs(groups: readonly BlockGroup[]): number[] {
  return groups.map((group) => group.act);
}

/**
 * Gập tất cả các hồi.
 *
 * @returns Danh sách rỗng.
 */
export function closeAllActs(): number[] {
  return [];
}

/**
 * Cảnh báo kế tiếp khi bấm "Tới cảnh báo i/n": đi vòng tròn, bắt đầu từ cảnh báo đầu.
 *
 * @param cursor - Cảnh báo vừa tới, -1 khi chưa tới cảnh báo nào.
 * @param total - Số cảnh báo.
 * @returns Vị trí cảnh báo kế tiếp; -1 khi không có cảnh báo.
 */
export function nextWarningCursor(cursor: number, total: number): number {
  if (total === 0) {
    return -1;
  }

  const next = (cursor + 1) % total;

  return next;
}

/**
 * Bảo đảm một hồi đang mở (không bao giờ gập), dùng khi bấm mục lục để cuộn tới hồi.
 *
 * @param open - Các hồi đang mở.
 * @param act - Hồi cần tới.
 * @returns Danh sách hồi mở có chứa `act`.
 */
export function ensureActOpen(open: readonly number[], act: number): number[] {
  if (open.includes(act)) {
    return [...open];
  }

  return toggleAct(open, act);
}

/**
 * Khối kế khi bấm Tab (+1) hoặc Shift+Tab (-1) lúc đang sửa.
 *
 * @param current - Khối đang sửa.
 * @param delta - +1 sang khối sau, -1 sang khối trước.
 * @param total - Số khối.
 * @returns Vị trí khối kế; null khi ra ngoài biên (thoát chế độ sửa).
 */
export function nextEditTarget(current: number, delta: number, total: number): number | null {
  const target = current + delta;
  if (target < 0 || target >= total) {
    return null;
  }

  return target;
}
