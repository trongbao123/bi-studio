import { NEWS_PAGE_MAX_BYTES, PAGE_CONCURRENCY } from "@/lib/football/constants/news.constant";
import type { FootballArticle } from "@/lib/football/feed";
import { parseArticlePage, type ArticlePage } from "@/lib/football/feed-page";
import { fetchNewsText } from "./football-news-fetch";

/** Số trang đã xin và số trang đọc được thân bài của một báo. */
export interface PageStats {
  requested: number;
  loaded: number;
}

interface PageRequest {
  url: string;
  fetchImpl: typeof fetch;
}

async function loadPage({ url, fetchImpl }: PageRequest): Promise<ArticlePage | null> {
  try {
    const html = await fetchNewsText({ url, fetchImpl, maxBytes: NEWS_PAGE_MAX_BYTES });

    return parseArticlePage({ html, url });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`⚠ Không đọc được bài ${url}: ${message}`);

    return null;
  }
}

/** Tải các trang bài song song, tối đa `PAGE_CONCURRENCY` cùng lúc; trang hỏng cho giá trị null. */
export async function loadArticlePages({ articles, fetchImpl }: { articles: FootballArticle[]; fetchImpl: typeof fetch }): Promise<Map<string, ArticlePage | null>> {
  const pages = new Map<string, ArticlePage | null>();
  const queue = [...articles];
  const worker = async () => {
    for (let article = queue.shift(); article; article = queue.shift()) {
      const page = await loadPage({ url: article.url, fetchImpl });
      pages.set(article.url, page);
    }
  };
  await Promise.all(Array.from({ length: PAGE_CONCURRENCY }, worker));

  return pages;
}
