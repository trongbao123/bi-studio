import { afterEach, describe, expect, it, vi } from "vitest";
import { excerpt, fetchSource, numberedSource, parseSource } from "./source-text";

const MIN_PARAGRAPHS = 400;
const paragraphs = Array.from({ length: MIN_PARAGRAPHS }, (_, index) => `Paragraph ${index + 1}\r\nsecond line.`);
const BOOK = `Header\r\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\r\n\r\n${paragraphs.join("\r\n\r\n")}\r\n\r\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\r\nLicense`;

describe("nguyên bản", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("bỏ phần đầu và giấy phép, tách đoạn văn, nối dòng", () => {
    const source = parseSource(BOOK);

    expect(source).toHaveLength(MIN_PARAGRAPHS);
    expect(source[0]).toBe("Paragraph 1 second line.");
    expect(source.at(-1)).not.toContain("License");
  });

  it("đánh số từ 1 và trích đúng khoảng, chồng nhau thì chỉ lấy một lần", () => {
    const source = parseSource(BOOK);

    expect(numberedSource(source).startsWith("[1] Paragraph 1")).toBe(true);
    expect(excerpt(source, [{ tu: 2, den: 3 }, { tu: 3, den: 4 }]).match(/^\[\d+\]/gm)).toEqual(["[2]", "[3]", "[4]"]);
  });

  it("trang lỗi hoặc sách cụt thì không nhận", () => {
    expect(() => parseSource("<html>Too many requests</html>")).toThrow("nguyên bản");
    expect(() => parseSource(BOOK.slice(0, 900))).toThrow("nguyên bản");
  });

  it("nguồn chính hỏng thì lấy ở nguồn dự phòng", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(new Response(BOOK));
    vi.stubGlobal("fetch", fetchMock);

    expect(await fetchSource(2852)).toHaveLength(MIN_PARAGRAPHS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
