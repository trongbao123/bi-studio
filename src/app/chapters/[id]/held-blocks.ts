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
