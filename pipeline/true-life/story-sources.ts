import { siteOf } from "./article-site";
import { MIN_ARTICLES, MIN_SITES, MIN_SOURCE_CHARS } from "./constants/true-life.constant";

/** Bài nguồn đã lọc sẵn của một chuyện. */
export interface ArticleSources {
  /** Từng đoạn văn của mọi bài, nối theo thứ tự bài; dàn ý và khâu soát trỏ về số thứ tự đoạn. */
  source: string[];
  /** Địa chỉ của từng bài. */
  urls: string[];
}

interface ReadingCheck {
  reading: unknown;
  sources: readonly string[];
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isArticleSources(reading: unknown): reading is ArticleSources {
  if (typeof reading !== "object" || reading === null) {
    return false;
  }

  return "source" in reading && "urls" in reading && isTextList(reading.source) && isTextList(reading.urls);
}

/**
 * Kiểm bài nguồn lấy từ kho trước khi đưa cho máy viết; dữ liệu sai khuôn chỉ bị từ chối, không ném lỗi.
 * @param check - bài đọc lấy từ kho và địa chỉ bài nguồn của chuyện trên kệ
 * @returns lý do từ chối, rỗng khi dùng được
 */
export function readingProblems({ reading, sources }: ReadingCheck): string[] {
  if (!isArticleSources(reading)) {
    return ["chưa có bài nguồn đúng khuôn."];
  }

  const uniqueUrls = [...new Set(reading.urls)];
  const hostSites = uniqueUrls.map((url) => siteOf(URL.parse(url)?.hostname ?? ""));
  const sites = new Set(hostSites);
  const isOnShelf = uniqueUrls.every((url) => sources.includes(url));
  const characters = reading.source.reduce((total, text) => total + text.trim().length, 0);
  const problems: string[] = [];
  if (uniqueUrls.length < MIN_ARTICLES) {
    problems.push(`cần ít nhất ${MIN_ARTICLES} bài.`);
  }

  if (sites.size < MIN_SITES) {
    problems.push(`cần ít nhất ${MIN_SITES} trang khác nhau.`);
  }

  if (!isOnShelf) {
    problems.push("có địa chỉ ngoài kệ.");
  }

  if (characters < MIN_SOURCE_CHARS) {
    problems.push(`cần ít nhất ${MIN_SOURCE_CHARS} chữ.`);
  }

  return problems;
}
