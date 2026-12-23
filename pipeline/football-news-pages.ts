import { NEWS_PAGE_MAX_BYTES, PAGE_BUDGET_MS, PAGE_CONCURRENCY_PER_HOST } from "@/lib/football/constants/news.constant";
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

/** Tải trang bài, song song giữa các tên miền nhưng ít request mỗi tên miền; quá tổng hạn thì thôi; trang hỏng cho null. */
export async function loadArticlePages({ articles, fetchImpl }: { articles: FootballArticle[]; fetchImpl: typeof fetch }): Promise<Map<string, ArticlePage | null>> {
  const pages = new Map<string, ArticlePage | null>();
  const deadline = Date.now() + PAGE_BUDGET_MS;
  const drain = async (group: FootballArticle[] = []) => {
    const queue = [...group];
    const worker = async () => {
      for (let article = queue.shift(); article && Date.now() < deadline; article = queue.shift()) {
        const page = await loadPage({ url: article.url, fetchImpl });
        pages.set(article.url, page);
      }
    };
    const workers = Array.from({ length: PAGE_CONCURRENCY_PER_HOST }, worker);
    await Promise.all(workers);
  };
  const grouped = Object.groupBy(articles, (article) => URL.parse(article.url)?.hostname ?? "");
  const hosts = Object.values(grouped);
  const draining = hosts.map(drain);
  await Promise.all(draining);

  return pages;
}
