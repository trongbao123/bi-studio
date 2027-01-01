import { afterEach, describe, expect, it, vi } from "vitest";
import { excerpt, fetchSource, numberedSource, parseSource, storyFrom } from "./source-text";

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

    expect(await fetchSource({ gutenbergId: 2852 })).toHaveLength(MIN_PARAGRAPHS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("AC-2: sách là tuyển tập thì chỉ trả đúng vụ cần kể", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(BOOK)));
    const story = { from: "Paragraph 101 second line.", until: "Paragraph 301 second line." };
    const source = await fetchSource({ gutenbergId: 1661, story });

    expect(source).toHaveLength(200);
    expect(source.at(-1)).toBe("Paragraph 300 second line.");
  });
});

describe("cắt một vụ khỏi tuyển tập", () => {
  const tale = (name: string) => Array.from({ length: 150 }, (_, index) => `${name} ${index}`);
  const collection = ["I. ONE", "II. TWO", "I. ONE", ...tale("one"), "II. TWO", ...tale("two")];

  it("AC-2: mục lục nhắc cùng tên vẫn lấy đúng thân truyện", () => {
    expect(storyFrom(collection, { from: "I. ONE", until: "II. TWO" })).toEqual(["I. ONE", ...tale("one")]);
  });

  it("AC-2: vụ cuối sách thì lấy tới hết", () => {
    expect(storyFrom(collection, { from: "II. TWO" })).toEqual(["II. TWO", ...tale("two")]);
  });

  it.each([
    ["không có tên vụ", { from: "III. THREE" }],
    ["không có tên vụ kế", { from: "I. ONE", until: "III. THREE" }],
    ["vụ kế đứng trước", { from: "II. TWO", until: "I. ONE" }],
    ["vụ quá ngắn", { from: "two 140" }],
  ])("AC-2: %s thì báo lỗi, không kể nhầm", (_, story) => {
    expect(() => storyFrom(collection, story)).toThrow("Không cắt được vụ");
  });
});
