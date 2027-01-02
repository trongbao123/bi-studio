import { describe, expect, it } from "vitest";
import { MIN_ARTICLES, MIN_SITES, MIN_SOURCE_CHARS } from "./constants/true-life.constant";
import { readingProblems } from "./story-sources";

const SOURCES = [
  "https://vnexpress.net/bai-1",
  "https://tuoitre.vn/bai-2",
  "https://thanhnien.vn/bai-3",
  "https://www.vnexpress.net/bai-4",
  "https://m.vnexpress.net/bai-5",
];
const urls = SOURCES.slice(0, MIN_ARTICLES);
const source = ["a".repeat(MIN_SOURCE_CHARS)];
const check = (reading: unknown) => readingProblems({ reading, sources: SOURCES });

describe("readingProblems", () => {
  it("nhận bài đọc đủ bài, đủ trang, đủ chữ", () => {
    expect(check({ source, urls })).toEqual([]);
  });

  it.each([
    ["chưa có", undefined],
    ["null", null],
    ["chuỗi", "abc"],
    ["thiếu source", { urls }],
    ["thiếu urls", { source }],
    ["source không phải mảng", { source: "abc", urls }],
    ["source chứa số", { source: [1], urls }],
    ["urls chứa null", { source, urls: [null] }],
  ])("từ chối khuôn sai mà không ném lỗi: %s", (_name, reading) => {
    expect(check(reading)).not.toEqual([]);
  });

  it("từ chối bài đọc trống", () => {
    expect(check({ source: [], urls: [] })).not.toEqual([]);
  });

  it("từ chối khi thiếu url không trùng", () => {
    const repeated = [urls[0], urls[1], urls[1]];

    expect(check({ source, urls: repeated }).join(" ")).toContain(`${MIN_ARTICLES} bài`);
  });

  it("coi www và m là cùng một trang", () => {
    const sameSite = [SOURCES[0], SOURCES[3], SOURCES[4]];

    expect(check({ source, urls: sameSite }).join(" ")).toContain(`${MIN_SITES} trang`);
  });

  it("từ chối url không thuộc bài nguồn của kệ", () => {
    const foreign = [...urls, "https://dantri.com.vn/la"];

    expect(check({ source, urls: foreign }).join(" ")).toContain("ngoài kệ");
  });

  it("từ chối khi tổng chữ dưới mức tối thiểu", () => {
    const short = ["a".repeat(MIN_SOURCE_CHARS - 1)];

    expect(check({ source: short, urls }).join(" ")).toContain("chữ");
  });

  it("cộng chữ của mọi bài", () => {
    const half = "a".repeat(MIN_SOURCE_CHARS / 2);

    expect(check({ source: [half, half], urls })).toEqual([]);
  });
});
