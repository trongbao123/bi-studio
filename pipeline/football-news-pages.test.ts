import { describe, expect, it, vi } from "vitest";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { collectFootballNews, fetchNewsText } from "./football-news";

const NOW = new Date("2026-12-23T13:00:00Z");
const REQUEST = { date: "2026-12-23", edition: FootballEdition.EVENING, now: NOW, used: [] };
const TITLES = ["Arsenal công bố áo mới", "Haaland chấn thương ở Man City", "Ruiz chia tay Brighton", "Liverpool gia hạn với thủ môn"];
const SENTENCE = "Đội chủ nhà kiểm soát bóng tốt và tạo nhiều cơ hội. ";

const item = ({ title, link }: { title: string; link: string }) => `<item><title>${title}</title><link>${link}</link><pubDate>Wed, 23 Dec 2026 10:00:00 +0700</pubDate></item>`;
const feedOf = (items: string[]) => ["<rss>", ...items, "</rss>"].join("");
const vnItems = TITLES.map((title, index) => item({ title, link: ["https://vnexpress.net/", index, ".html"].join("") }));
const espnItems = ["fresh", "stale", "broken"].map((slug) => item({ title: "Rovers sign " + slug, link: "https://www.espn.com/soccer/" + slug }));
const vnFeed = feedOf(vnItems);
const espnFeed = feedOf(espnItems);
const datedPage = (date: string) => `<script type="application/ld+json">{"@type":"NewsArticle","datePublished":"${date}"}</script><div class="article-body"><p>${SENTENCE}</p></div>`;
const responses: Record<string, () => Response> = {
  "https://vnexpress.net/rss/the-thao.rss": () => new Response(vnFeed),
  "https://www.espn.com/espn/rss/soccer/news": () => new Response(espnFeed),
  "https://fantasy.premierleague.com/api/fixtures/": () => new Response("[]"),
  "https://fantasy.premierleague.com/api/bootstrap-static/": () => new Response('{"teams":[]}'),
  "https://www.espn.com/soccer/fresh": () => new Response(datedPage("2026-12-23T02:00:00Z")),
  "https://www.espn.com/soccer/stale": () => new Response(datedPage("2026-12-18T02:00:00Z")),
  "https://vnexpress.net/1.html": () => new Response("cấm", { status: 403 }),
};
const respond = (url: string) => {
  const known = responses[url]?.();
  if (known) return known;
  if (url.endsWith(".html")) return new Response(`<article class="fck_detail "><p>${SENTENCE.repeat(60)}</p></article>`);
  if (url.includes("rss")) return new Response("<rss></rss>");

  return new Response("không có", { status: 404 });
};
const fakeFetch = () => vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  void init;

  return respond(String(input));
});

describe("B1 M1 tải trang bài", () => {
  it("lấy thân bài, bài hỏng lùi về tóm tắt và đếm theo báo", async () => {
    const news = await collectFootballNews({ ...REQUEST, fetchImpl: fakeFetch() });
    const bodies = news.stories.flatMap((story) => story.articles).filter((article) => article.body);

    expect(bodies.length).toBeGreaterThanOrEqual(3);
    expect(news.pages.vnexpress).toEqual({ requested: 4, loaded: 3 });
    expect(news.usefulWords).toBeGreaterThan(1500);
    expect(news.enough).toBe(true);
  });

  it("ESPN lấy ngày của trang; ngoài cửa sổ hoặc không đọc được thì bỏ", async () => {
    const news = await collectFootballNews({ ...REQUEST, fetchImpl: fakeFetch() });
    const espn = news.stories.flatMap((story) => story.articles).filter((article) => article.sourceId === "espn");

    expect(espn.map((article) => [article.title, article.publishedAt.toISOString()])).toEqual([["Rovers sign fresh", "2026-12-23T02:00:00.000Z"]]);
  });

  it("ngày đấu chỉ có trong thân bài thì gộp trận sau khi tải, không mất bài", async () => {
    const titles = ["HAGL thoát nhóm cuối bảng", "Pleiku mở hội cùng HAGL", "Jacintho giúp HAGL thắng"];
    const items = titles.map((title, index) => item({ title, link: ["https://vnexpress.net/h", index, ".html"].join("") }).replace("</title>", "</title><description>Trận gặp Hà Tĩnh.</description>"));
    const dated = () => new Response('<article class="fck_detail"><p>Tối 22/12, chủ nhà thắng 1-0.</p></article>');
    const fetchImpl = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input);
      if (url === "https://vnexpress.net/rss/the-thao.rss") return new Response(feedOf(items));

      return url.startsWith("https://vnexpress.net/h") ? dated() : respond(url);
    });
    const news = await collectFootballNews({ ...REQUEST, fetchImpl });

    const matches = news.stories.filter((story) => story.title.includes("HAGL"));

    expect(matches.map((story) => story.articles.length)).toEqual([3]);
  });

  it("bài nào không vào tin nào cũng có lý do ghi lại", async () => {
    const news = await collectFootballNews({ ...REQUEST, fetchImpl: fakeFetch() });
    const inStories = news.stories.flatMap((story) => story.articles.map((article) => article.url));
    const fromFeeds = news.feeds.flatMap((feed) => feed.articles.map((article) => article.url));
    const dropped = new Set(news.dropped.map((entry) => entry.url));

    expect(fromFeeds.filter((url) => !inStories.includes(url) && !dropped.has(url))).toEqual([]);
    expect(news.dropped.map((entry) => entry.reason).join()).toContain("ESPN");
  });

  it("429 thì chờ rồi thử lại đúng một lần", async () => {
    const limited = () => new Response("chậm lại", { status: 429, headers: { "retry-after": "0" } });
    const once = vi.fn(async () => new Response("ok")).mockResolvedValueOnce(limited());

    expect(await fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl: once })).toBe("ok");

    const always = vi.fn(async () => limited());

    await expect(fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl: always })).rejects.toThrow(/429/);
    expect(always).toHaveBeenCalledTimes(2);
  });

  it("tải trang bài không quá hai request một lúc cho một tên miền", async () => {
    let running = 0;
    let peak = 0;
    const slow = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input);
      if (!url.endsWith(".html")) return respond(url);
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;

      return respond(url);
    });
    await collectFootballNews({ ...REQUEST, fetchImpl: slow });

    expect(peak).toBe(2);
  });

  it("trần dung lượng theo loại request", async () => {
    const fetchImpl = vi.fn(async () => new Response("x".repeat(2_000_000)));

    await expect(fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl, maxBytes: 1_000_000 })).rejects.toThrow(/quá lớn/);
  });

  it("feed lớn hơn trần RSS bị bỏ", async () => {
    const huge = vi.fn(async (input: string | URL | Request) => (String(input).includes("vnexpress.net/rss") ? new Response(`<rss>${" ".repeat(1_500_000)}</rss>`) : respond(String(input))));
    const news = await collectFootballNews({ ...REQUEST, fetchImpl: huge });

    expect(news.feeds.find((feed) => feed.id === "vnexpress")?.error).toContain("quá lớn");
  });
});
