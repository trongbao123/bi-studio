/** Đoạn văn của chương: ngăn bằng dòng trống; chương AI viết chỉ xuống dòng đơn thì tính mỗi dòng là một đoạn. */
export function splitParagraphs(content: string): string[] {
  const byBlankLine = content.split(/\n{2,}/);
  return byBlankLine.length > 1 ? byBlankLine : content.split(/\n/);
}
