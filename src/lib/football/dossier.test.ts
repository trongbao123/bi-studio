import { describe, expect, it } from "vitest";
import { buildFootballDossier, hasEnoughFootballNews, stripScores } from "./dossier";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { parsePremierLeagueFixtures, type PremierLeagueFixture } from "./fixtures";
import { footballNewsWindow, mergeFootballStories } from "./stories";

const DATE = "2026-12-22";
const WINDOW = footballNewsWindow({ date: DATE, edition: FootballEdition.MORNING });
const TITLES = ["HAGL thắng Hà Tĩnh 1-0", "Ruiz chia tay Brighton", "Maradona: bác sĩ lĩnh án tù", "Haaland chấn thương", "Ronaldo vào chung kết", "Chelsea thua 0–2"];
const FPL_URL = "https://fantasy.premierleague.com/api/fixtures/";
const FIXTURES = parsePremierLeagueFixtures({
  rows: [{ id: 1, kickoff_time: "2026-12-21T20:00:00Z", finished: true, started: true, team_h: 6, team_a: 2, team_h_score: 0, team_a_score: 2 }],
  bootstrap: { teams: [{ id: 2, name: "Aston Villa" }, { id: 6, name: "Chelsea" }] },
});

const article = ({ title, ...over }: Partial<FootballArticle> & { title: string }): FootballArticle => ({
  sourceId: "vnexpress", outlet: "VnExpress", lang: NewsLang.VI, title, summary: "", url: `https://vnexpress.net/${encodeURIComponent(title)}`, publishedAt: new Date("2026-12-21T20:00:00Z"), ...over,
});
const merge = (articles: FootballArticle[]) => mergeFootballStories({ articles, window: WINDOW, used: [] });
const stories = (count: number) => merge(TITLES.slice(0, count).map((title) => article({ title })));
const dossierOf = ({ list, fixtures = [] }: { list: ReturnType<typeof merge>; fixtures?: PremierLeagueFixture[] }) =>
  buildFootballDossier({ date: DATE, edition: FootballEdition.MORNING, window: WINDOW, stories: list, fixtures, now: new Date("2026-12-22T01:00:00Z") });

describe("hồ sơ bản tin", () => {
  it("AC-5 đúng 3 tin là thiếu, đúng 4 tin là đủ", () => {
    const body = "Đội chủ nhà kiểm soát bóng tốt và tạo nhiều cơ hội. ".repeat(60);
    const rich = (count: number) => merge(TITLES.slice(0, count).map((title) => article({ title, body })));

    expect(hasEnoughFootballNews(rich(3))).toBe(false);
    expect(hasEnoughFootballNews(rich(4))).toBe(true);
  });

  it("nguồn đều kind web, tỉ số chỉ đến từ FPL", () => {
    const dossier = dossierOf({ list: stories(6), fixtures: FIXTURES });
    const results = dossier.sources.filter((s) => s.url === FPL_URL);
    const news = dossier.sources.filter((s) => s.url !== FPL_URL);

    expect(dossier.topic).toBe("Bản tin bóng đá sáng 22/12/2026");
    expect(dossier.sources.every((s) => s.kind === "web")).toBe(true);
    expect(results.map((s) => s.text).join("\n")).toContain("Chelsea 0-2 Aston Villa (03:00 ngày 22/12, đã kết thúc)");
    expect(news).toHaveLength(6);
    expect(news.map((s) => `${s.title}\n${s.text}`).join("\n")).not.toMatch(/\d\s?[-–]\s?\d/);
  });

  it("không có trận thì không có nguồn FPL", () => {
    expect(dossierOf({ list: stories(4) }).sources).toHaveLength(4);
  });

  it("tin gộp nêu đủ tên báo và trạng thái tin đồn", () => {
    const merged = merge([
      article({ title: "Man Utd cân nhắc chiêu mộ Ivan Toney" }),
      article({ title: "Man Utd consider move for striker Toney", outlet: "BBC", lang: NewsLang.EN, url: "https://www.bbc.co.uk/t" }),
    ]);
    const [source] = dossierOf({ list: merged }).sources;

    expect(source.text).toContain("Báo đưa: VnExpress, BBC.");
    expect(source.text).toContain("tin đồn");
  });

  it("tiêu đề đã có dấu kết câu thì không thêm dấu chấm", () => {
    const [source] = dossierOf({ list: merge([article({ title: "Man Utd còn cứu được không?", summary: "Chưa rõ." })]) }).sources;

    expect(source.text).toContain("VnExpress: Man Utd còn cứu được không? Chưa rõ.");
  });

  it("tối đa 25 bài", () => {
    const titles = Array.from({ length: 40 }, (_, index) => `Cầu thủ Zed${"abcdefghij"[index % 10]}${"klmnopqrst"[Math.floor(index / 10)]} giải nghệ`);
    const many = merge(titles.map((title) => article({ title })));

    expect(many.length).toBeGreaterThan(25);
    expect(dossierOf({ list: many }).sources).toHaveLength(25);
  });
});

describe("AC-3 gỡ tỉ số khỏi tin", () => {
  it.each([
    ["Aston Villa thắng Chelsea 2-0 ở vòng 16", "Aston Villa thắng Chelsea ở vòng 16"],
    ["Chelsea 0-2 Aston Villa", "Chelsea – Aston Villa"],
    ["Tối 21-12, Nam Định thắng 3 - 1.", "Tối 21-12, Nam Định thắng."],
    ["hoà 1–1 sân khách", "hoà sân khách"],
    ["thắng 20-0 ở vòng loại", "thắng ở vòng loại"],
    ["án 3-10 năm tù, từ ngày 22-28", "án 3-10 năm tù, từ ngày 22-28"],
    ["mùa giải 2026-2027 của U.23", "mùa giải 2026-2027 của U.23"],
    ["Man Utd's 1973-74 campaign", "Man Utd's 1973-74 campaign"],
    ["sơ đồ 3-4-3", "sơ đồ 3-4-3"],
    ["thắng Al Kholood với tỷ số 2-0 ngày 21.12", "thắng Al Kholood với tỷ số ngày 21.12"],
    ["thua 1-3 ngày 20.12", "thua ngày 20.12"],
  ].map(([raw, clean]) => ({ raw, clean })))("$raw", ({ raw, clean }) => {
    expect(stripScores(raw)).toBe(clean);
  });
});
