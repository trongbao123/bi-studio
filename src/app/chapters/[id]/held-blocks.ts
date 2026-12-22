/** Một khối chữ của kịch bản kèm đúng phần xuống dòng đứng sau nó. */
export interface HeldBlock {
  /** Chữ của khối, không gồm dòng trống phân cách. */
  text: string;
  /** Ký tự phân cách đứng sau khối (một hay nhiều dòng trống, có thể là CRLF); rỗng ở khối cuối. */
  separator: string;
}

/** Từ hai dòng trống liền nhau trở lên, kể cả CRLF, là ranh giới giữa hai khối. */
const BLOCK_BOUNDARY = /((?:\r?\n){2,})/u;

/**
 * Chia toàn văn thành các khối theo dòng trống, giữ nguyên ký tự phân cách để ghép lại không mất ký tự.
 *
 * @param content - Toàn văn kịch bản.
 * @returns Danh sách khối; chuỗi rỗng không có khối nào.
 */
export function splitBlocks(content: string): HeldBlock[] {
  const parts = content.split(BLOCK_BOUNDARY);
  const blocks: HeldBlock[] = [];

  for (let index = 0; index < parts.length; index += 2) {
    const text = parts[index];
    const separator = parts[index + 1] ?? "";
    blocks.push({ text, separator });
  }

  const last = blocks.at(-1);
  const isEmptyTail = last?.text === "" && last.separator === "";
  if (isEmptyTail) {
    blocks.pop();
  }

  return blocks;
}

/**
 * Ghép các khối lại thành toàn văn: chữ khối rồi phân cách, theo đúng thứ tự.
 *
 * @param blocks - Các khối, có thể đã sửa chữ.
 * @returns Toàn văn.
 */
export function joinBlocks(blocks: readonly HeldBlock[]): string {
  const pieces = blocks.map((block) => `${block.text}${block.separator}`);

  return pieces.join("");
}

/**
 * Đổi chữ của một khối, không đụng phân cách và các khối khác.
 *
 * @param blocks - Các khối hiện có.
 * @param index - Vị trí khối cần sửa.
 * @param text - Chữ mới của khối.
 * @returns Danh sách khối mới; danh sách cũ không đổi.
 */
export function replaceBlockText(blocks: readonly HeldBlock[], index: number, text: string): HeldBlock[] {
  return blocks.map((block, position) => (position === index ? { ...block, text } : block));
}

/** Các khối liên tiếp cùng một hồi, để gập/mở cả hồi. */
export interface BlockGroup {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Tên hiện ở đầu hồi. */
  label: string;
  /** Vị trí các khối của hồi trong danh sách khối. */
  blockIndexes: number[];
}

/**
 * Gộp các khối liên tiếp cùng hồi thành nhóm; thiếu nhãn thì đặt "Hồi N".
 *
 * @param blockActs - Số hồi của từng khối, cùng thứ tự với danh sách khối.
 * @param actLabels - Nhãn hồi, phần tử đầu là hồi 1.
 * @returns Các nhóm theo thứ tự khối; không có khối thì không có nhóm.
 */
export function groupBlocksByAct(blockActs: readonly number[], actLabels: readonly string[]): BlockGroup[] {
  const groups: BlockGroup[] = [];

  for (const [index, act] of blockActs.entries()) {
    const last = groups.at(-1);
    if (last?.act === act) {
      last.blockIndexes.push(index);
      continue;
    }

    const label = actLabels[act - 1] ?? `Hồi ${act}`;
    groups.push({ act, label, blockIndexes: [index] });
  }

  return groups;
}

/**
 * Khối chứa một vị trí ký tự của toàn văn (phần phân cách thuộc khối đứng trước nó).
 *
 * @param blocks - Các khối.
 * @param offset - Vị trí ký tự trong toàn văn đã ghép.
 * @returns Vị trí khối; -1 khi vị trí nằm ngoài toàn văn.
 */
export function blockIndexAtOffset(blocks: readonly HeldBlock[], offset: number): number {
  let start = 0;

  for (const [index, block] of blocks.entries()) {
    const end = start + block.text.length + block.separator.length;
    if (offset >= start && offset < end) {
      return index;
    }

    start = end;
  }

  return -1;
}

/**
 * Số khối có chữ khác bản gốc.
 *
 * @param blocks - Các khối hiện tại.
 * @param original - Các khối lúc mở trình sửa.
 * @returns Số khối đã sửa.
 */
export function countEditedBlocks(blocks: readonly HeldBlock[], original: readonly HeldBlock[]): number {
  return blocks.filter((block, index) => block.text !== original[index]?.text).length;
}

/**
 * Số từ của một khối, tách theo khoảng trắng.
 *
 * @param text - Chữ của khối.
 * @returns Số từ; khối chỉ có khoảng trắng là 0.
 */
export function countBlockWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed === "") {
    return 0;
  }

  const words = trimmed.split(/\s+/u);

  return words.length;
}

/**
 * Số hồi của từng khối: dùng dữ liệu của trang khi khớp số khối, không thì cả kịch bản là hồi 1.
 *
 * @param blocks - Các khối.
 * @param blockActs - Số hồi từng khối từ trang, có thể rỗng.
 * @returns Số hồi từng khối, cùng thứ tự với `blocks`.
 */
export function actNumbersOf(blocks: readonly HeldBlock[], blockActs: readonly number[]): number[] {
  if (blockActs.length === blocks.length) {
    return [...blockActs];
  }

  return blocks.map(() => 1);
}
