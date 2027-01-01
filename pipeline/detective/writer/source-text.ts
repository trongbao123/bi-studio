const FETCH_TIMEOUT_MS = 60_000;
/** Sách ngắn nhất trên hàng có gần 800 đoạn văn; ít hơn nhiều là trang lỗi hoặc tải cụt. */
const MIN_PARAGRAPHS = 300;
const BOOK_START = /\*\*\* START OF TH[^\n]*\n/;
const BOOK_END = /\*\*\* END OF TH/;

/** Các đoạn văn của nguyên bản, theo thứ tự. */
export type SourceText = readonly string[];

/** Khoảng đoạn văn, đánh số từ 1, tính cả hai đầu. */
export interface ParagraphRange {
  /** Đoạn đầu. */
  tu: number;
  /** Đoạn cuối. */
  den: number;
}

const sourceUrls = (id: number) => [
  `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
  `https://gutenberg.pglaf.org/cache/epub/${id}/pg${id}.txt`,
];

/**
 * Bỏ phần đầu và giấy phép của Gutenberg, tách thành đoạn văn.
 * @param text - nội dung file tải về
 * @returns các đoạn văn, mỗi đoạn một dòng
 * @throws Error khi không phải sách hoặc bị cụt
 */
export function parseSource(text: string): SourceText {
  const [, afterStart = ""] = text.replace(/\r\n?/g, "\n").split(BOOK_START);
  const bookParts = afterStart.split(BOOK_END);
  const [body] = bookParts;
  const paragraphs = body.split(/\n\s*\n/).map((paragraph) => paragraph.replace(/\s+/g, " ").trim()).filter(Boolean);
  const isWhole = bookParts.length > 1 && paragraphs.length >= MIN_PARAGRAPHS;
  if (!isWhole) {
    throw new Error("File tải về không phải nguyên bản đầy đủ.");
  }

  return paragraphs;
}

function numbered(paragraph: string, index: number): string {
  const position = index + 1;

  return `[${position}] ${paragraph}`;
}

/**
 * Cả cuốn, mỗi đoạn văn mang số thứ tự để dàn ý trỏ về.
 * @param source - nguyên bản
 * @returns chữ đưa cho AI
 */
export function numberedSource(source: SourceText): string {
  const lines = source.map(numbered);

  return lines.join("\n");
}

/**
 * Trích các khoảng đoạn văn, theo thứ tự trong sách, không lấy trùng.
 * @param source - nguyên bản
 * @param ranges - các khoảng cần lấy
 * @returns chữ trích kèm số thứ tự
 */
export function excerpt(source: SourceText, ranges: readonly ParagraphRange[]): string {
  const isWanted = (position: number) => ranges.some(({ tu, den }) => position >= tu && position <= den);
  const lines = source.map(numbered).filter((_, index) => isWanted(index + 1));

  return lines.join("\n");
}

async function download(url: string): Promise<SourceText> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const bookPage = await fetch(url, { signal });
  if (!bookPage.ok) {
    throw new Error(`Nguồn sách trả ${bookPage.status}.`);
  }

  const text = await bookPage.text();

  return parseSource(text);
}

/**
 * Tải nguyên bản, hỏng thì sang nguồn dự phòng.
 * @param gutenbergId - mã sách
 * @returns các đoạn văn
 * @throws Error khi mọi nguồn đều hỏng
 */
export async function fetchSource(gutenbergId: number): Promise<SourceText> {
  const [main, mirror] = sourceUrls(gutenbergId);

  return download(main).catch(() => download(mirror));
}
