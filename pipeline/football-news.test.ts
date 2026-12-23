import { describe, expect, it, vi } from "vitest";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { collectFootballNews, fetchNewsText, fetchPremierLeagueFixtures } from "./football-news";

const NOW = new Date("2026-12-23T13:00:00Z");
const FOUR = ["Arsenal công bố áo mới", "Haaland chấn thương ở Man City", "Ruiz chia tay Brighton", "Liverpool gia hạn với thủ môn"];
const REQUEST = { date: "2026-12-23", edition: FootballEdition.EVENING, now: NOW, used: [] };

const feedXml = (...titles: string[]) => `<rss><channel>${titles
  .map((title, index) => `<item><title>${title}</title><link>https://vnexpress.net/${index}</link><pubDate>Wed, 23 Dec 2026 10:00:00 +0700</pubDate></item>`)
  .join("")}</channel></rss>`;
const respond = (url: string) => {
  if (url.includes("fixtures")) return new Response("[]");
  if (url.includes("bootstrap")) return new Response('{"teams":[]}');
  if (url.includes("vnexpress")) return new Response(feedXml(...FOUR));
  if (url.includes("tuoitre")) return new Response("<html>lỗi</html>");
  if (url.includes("thanhnien")) return new Response("cấm", { status: 403 });
  if (url.includes("dantri")) throw new Error("đứt mạng");

  return new Response(feedXml());
};
const fakeFetch = (handler: (url: string) => Response) => vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  void init;

  return handler(String(input));
});
const redirectTo = (location: string) => fakeFetch(() => new Response(null, { status: 302, headers: { location } }));

describe("tải tin", () => {
  it("một feed hỏng (403, HTML, đứt mạng) không làm hỏng lượt", async () => {
    const fetchImpl = fakeFetch(respond);
    const news = await collectFootballNews({ ...REQUEST, fetchImpl });

    expect(news.enough).toBe(true);
    expect(news.stories).toHaveLength(4);
    expect(news.feeds.filter((f) => f.error).map((f) => f.id)).toEqual(["tuoitre", "thanhnien", "dantri"]);
    expect(news.fixturesError).toBeNull();
    expect(fetchImpl.mock.calls.every(([, init]) => init?.redirect === "manual" && init.signal instanceof AbortSignal)).toBe(true);
  });

  it("FPL hỏng thì không có tỉ số, tin vẫn còn", async () => {
    const fetchImpl = fakeFetch((url) => (url.includes("fixtures") ? new Response("x", { status: 503 }) : respond(url)));
    const news = await collectFootballNews({ ...REQUEST, fetchImpl });

    expect(news.fixturesError).toContain("503");
    expect(news.dossier.sources).toHaveLength(4);
  });

  it("chuyển hướng trong danh sách thì theo", async () => {
    const fetchImpl = fakeFetch((url) => (url.endsWith("/a") ? new Response(null, { status: 301, headers: { location: "/b" } }) : new Response("ok")));

    expect(await fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl })).toBe("ok");
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual(["https://vnexpress.net/a", "https://vnexpress.net/b"]);
  });

  it.each(["https://evil.example/x", "http://vnexpress.net/x", "https://127.0.0.1/x", "https://169.254.169.254/x"])("chặn chuyển hướng tới %s", async (location) => {
    const fetchImpl = redirectTo(location);

    await expect(fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl })).rejects.toThrow(/không được phép/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("chuyển hướng vòng lặp bị cắt", async () => {
    const fetchImpl = redirectTo("https://vnexpress.net/a");

    await expect(fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl })).rejects.toThrow(/chuyển hướng/);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("URL đầu ngoài danh sách không được gọi", async () => {
    const fetchImpl = fakeFetch(() => new Response("ok"));

    await expect(fetchNewsText({ url: "https://evil.example/a", fetchImpl })).rejects.toThrow(/không được phép/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("phản hồi quá lớn bị bỏ", async () => {
    const fetchImpl = fakeFetch(() => new Response("x".repeat(9_000_000)));

    await expect(fetchNewsText({ url: "https://vnexpress.net/a", fetchImpl })).rejects.toThrow(/quá lớn/);
  });

  it("FPL đọc cả lịch lẫn tên đội", async () => {
    const match = { id: 1, kickoff_time: "2026-12-21T20:00:00Z", finished: true, started: true, team_h: 6, team_a: 2, team_h_score: 0, team_a_score: 2 };
    const teams = { teams: [{ id: 2, name: "Aston Villa" }, { id: 6, name: "Chelsea" }] };
    const fetchImpl = fakeFetch((url) => new Response(JSON.stringify(url.includes("fixtures") ? [match] : teams)));
    const fixtures = await fetchPremierLeagueFixtures(fetchImpl);

    expect(fixtures.map((f) => f.home)).toEqual(["Chelsea"]);
  });
});
