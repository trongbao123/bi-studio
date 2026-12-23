import { describe, expect, it } from "vitest";
import { buildFootballDossier, stripScores } from "./dossier";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { PremierLeagueFixture } from "./fixtures";
import { confirmedMatchKey, confirmFootballResults, unreportedResults } from "./match-scores";
import { buildStory, footballNewsWindow, type IdentifiedArticle } from "./stories";
import { detectFootballTeams } from "./teams";

const DATE = "2026-12-23";
const WINDOW = footballNewsWindow({ date: DATE, edition: FootballEdition.MORNING });
let serial = 0;

interface Report {
  outlet: string;
  body: string;
  title?: string;
  at?: string;
  lang?: NewsLang;
}

const report = ({ outlet, body, title = "Vòng đấu V-League", at = "2026-12-22T14:00:00Z", lang = NewsLang.VI }: Report): IdentifiedArticle => {
  serial += 1;

  return { id: `b${serial}`, sourceId: outlet.toLowerCase(), outlet, lang, title, summary: "", body, url: `https://example.vn/${serial}`, publishedAt: new Date(at) };
};
const confirm = (articles: IdentifiedArticle[]) => confirmFootballResults({ articles, window: WINDOW, fixtures: [] });
const linesOf = (results: ReturnType<typeof confirm>) => results.map(({ home, homeScore, awayScore, away }) => `${home} ${homeScore}-${awayScore} ${away}`);
const lines = (articles: IdentifiedArticle[]) => linesOf(confirm(articles));
const pairOfReports = (...bodies: [string, string]) => bodies.map((body, index) => report({ outlet: ["Một", "Hai"][index], body }));

const HAGL_A = "Tối 22/12, HAGL thắng Hà Tĩnh 1-0 ở vòng 13.";
const HAGL_B = "Chiều nay, trên sân nhà, CLB Hoàng Anh Gia Lai (HAGL) có chiến thắng 1-0 trước CLB Hà Tĩnh.";
const HAGL_LINE = "Hoàng Anh Gia Lai 1-0 Hồng Lĩnh Hà Tĩnh";

describe("hai báo khớp", () => {
  it("nêu tỉ số kèm ngày, tên báo, mã bài, sân và giải", () => {
    const first = report({ outlet: "Một", body: "Tối 22/12, HAGL thắng Hà Tĩnh 1-0 ở vòng 13 V-League." });
    const second = report({ outlet: "Hai", body: HAGL_B });

    expect(confirm([first, second])).toEqual([
      {
        home: "Hoàng Anh Gia Lai",
        away: "Hồng Lĩnh Hà Tĩnh",
        homeScore: 1,
        awayScore: 0,
        venueKnown: true,
        penalties: null,
        day: "22/12",
        kickoff: new Date("2026-12-22T05:00:00Z"),
        league: "V-League",
        sources: ["Một", "Hai"],
        articleIds: [first.id, second.id],
      },
    ]);
  });

  it.each([
    ["đội đứng sau, giúp", HAGL_A, "Trận thắng Hà Tĩnh 1-0 tối 22-12 giúp HAGL có 13 điểm."],
    ["đội đứng sau dấu phẩy", HAGL_A, "Đánh bại Hà Tĩnh 1-0 trên sân Pleiku tối 22/12, HAGL có 13 điểm."],
    ["đội thua nói trước", HAGL_A, "Tối 22/12, Hà Tĩnh thua HAGL 0-1."],
    ["thất bại trước", HAGL_A, "Thất bại 0-1 trước HAGL tối 22/12 khiến Hà Tĩnh tụt hạng."],
    ["với tỉ số", HAGL_A, "Tối 22.12, HAGL đánh bại CLB Hà Tĩnh với tỷ số 1-0."],
    ["tít liền", HAGL_A, "HAGL 1-0 Hà Tĩnh."],
    ["tiếng Anh", HAGL_A, "HAGL beat Ha Tinh and HAGL 1-0 Hà Tĩnh."],
  ])("đọc được mẫu: %s", (...[, first, second]) => {
    expect(lines(pairOfReports(first, second))).toEqual([HAGL_LINE]);
  });

  it("tít Anh beat X 2-1 và dòng tỉ số, ngày theo thứ trong tuần", () => {
    const espn = report({ outlet: "ESPN", lang: NewsLang.EN, title: "Lazio win Super Cup over Inter Milan", body: "Lazio beat Inter Milan 2-1 to win the Italian Super Cup on Tuesday.", at: "2026-12-22T22:50:00Z" });
    const guardian = report({ outlet: "The Guardian", lang: NewsLang.EN, title: "Lazio edge Inter", body: "Inter 1-2 Lazio (Spence 76; Isaksen 29, 56)", at: "2026-12-22T22:20:00Z" });

    expect(confirm([espn, guardian])).toMatchObject([{ home: "Inter Milan", away: "Lazio", homeScore: 1, awayScore: 2, venueKnown: true, day: "22/12", league: "Siêu cúp Italy" }]);
  });

  it("không có manh mối sân thì đánh dấu không rõ, đội thắng đứng trước", () => {
    const reports = pairOfReports("Tối 22/12, Hà Tĩnh thua HAGL 0-1.", "Tối 22/12, HAGL thắng Hà Tĩnh 1-0.");

    expect(confirm(reports)).toMatchObject([{ home: "Hoàng Anh Gia Lai", homeScore: 1, awayScore: 0, venueKnown: false }]);
  });

  it("hai báo nói sân ngược nhau thì giữ tỉ số, bỏ sân", () => {
    const reports = pairOfReports("Tối 22/12, chủ nhà HAGL thắng Hà Tĩnh 1-0.", "Tối 22/12, HAGL thắng chủ nhà Hà Tĩnh 1-0.");

    expect(confirm(reports)).toMatchObject([{ homeScore: 1, awayScore: 0, venueKnown: false }]);
  });

  it("đọc cả sapo khi thân bài không nhắc lại tỉ số", () => {
    const reports = pairOfReports(HAGL_A, "Đội bóng phố núi có 13 điểm.");
    reports[1].summary = "Chiều nay, HAGL thắng Hà Tĩnh 1-0.";

    expect(lines(reports)).toEqual([HAGL_LINE]);
  });

  it("sân nhà nói sau đội thua vẫn là sân của đội đứng đầu câu", () => {
    const body = "Tối 22/12, HAGL thắng Hà Tĩnh 1-0 trên sân nhà.";

    expect(confirm(pairOfReports(body, HAGL_B))).toMatchObject([{ home: "Hoàng Anh Gia Lai", venueKnown: true }]);
  });

  it("trận đêm khuya được lệch một ngày", () => {
    const reports = pairOfReports(HAGL_A, "Rạng sáng 23/12, HAGL thắng Hà Tĩnh 1-0.");
    reports[1].publishedAt = new Date("2026-12-23T00:30:00Z");

    expect(lines(reports)).toEqual([HAGL_LINE]);
  });

  it("hiệp một và chung cuộc trong cùng bài", () => {
    const body = "Hết hiệp một, HAGL hòa Hà Tĩnh 0-0. Phút 49, HAGL vượt lên dẫn 1-0. Chung cuộc tối 22/12, HAGL thắng Hà Tĩnh 1-0.";

    expect(lines(pairOfReports(body, HAGL_A))).toEqual([HAGL_LINE]);
  });

  it("luân lưu lưu riêng, tỉ số trận là tỉ số hòa", () => {
    const reports = pairOfReports("Tối 22/12, HAGL thắng Hà Tĩnh 4-2 ở loạt luân lưu sau khi hòa 1-1.", "Tối 22/12, HAGL hòa Hà Tĩnh 1-1 rồi thắng luân lưu 4-2.");
    reports.push(report({ outlet: "Ba", body: "Tối 22/12, HAGL đánh bại Hà Tĩnh 4-2 ở loạt luân lưu, hai đội hòa 1-1." }));

    expect(confirm(reports)).toMatchObject([{ homeScore: 1, awayScore: 1, penalties: { home: 4, away: 2 } }]);
  });
});

describe("không nêu", () => {
  it.each([
    ["một báo", [HAGL_A]],
    ["hai báo lệch", [HAGL_A, "Tối 22/12, HAGL thắng Hà Tĩnh 2-0."]],
    ["ba báo mà một lệch", [HAGL_A, HAGL_B, "Tối 22/12, HAGL hòa Hà Tĩnh 1-1."]],
    ["hai báo ngược đội thắng", [HAGL_A, "Tối 22/12, Hà Tĩnh thắng HAGL 1-0."]],
  ])("%s", (...[, bodies]) => {
    const reports = bodies.map((body, index) => report({ outlet: `Báo ${index}`, body }));

    expect(lines(reports)).toEqual([]);
  });

  it("một tên báo có hai bài vẫn là một nguồn", () => {
    expect(lines([report({ outlet: "Một", body: HAGL_A }), report({ outlet: "Một", body: HAGL_A })])).toEqual([]);
  });

  it("hai báo cùng dẫn một hãng tin là một nguồn", () => {
    const reports = pairOfReports("Tối 22/12, HAGL thắng Hà Tĩnh 1-0, theo Reuters.", "Theo Reuters, tối 22/12, HAGL đánh bại Hà Tĩnh 1-0.");

    expect(lines(reports)).toEqual([]);
  });

  it.each([
    ["lượt đi của cặp đấu", "Ở trận lượt đi tối 22/12, HAGL thắng Hà Tĩnh 1-0."],
    ["tổng tỉ số", "Tối 22/12, HAGL thắng Hà Tĩnh với tổng tỷ số 3-2."],
    ["aggregate", "HAGL beat Hà Tĩnh 3-2 on aggregate on Tuesday."],
    ["dự đoán", "Dự đoán tối 22/12: HAGL thắng Hà Tĩnh 2-1."],
    ["giả định", "Nếu tối 22/12 HAGL thắng Hà Tĩnh 1-0 thì thoát nhóm cuối."],
    ["nhắc trận cũ có chữ trước đó", "Trước đó, HAGL thắng Hà Tĩnh 1-0."],
    ["ngày cũ", "Hôm 1/11, HAGL thắng Hà Tĩnh 1-0."],
    ["đội trẻ", "Tối 22/12, HAGL thắng Hà Tĩnh 1-0 ở giải U21 quốc gia."],
    ["đội nữ", "Tối 22/12, đội nữ HAGL thắng Hà Tĩnh 1-0."],
    ["tân binh", "Tối 22/12, HAGL thắng Hà Tĩnh 2-3 tân binh."],
    ["sơ đồ", "Tối 22/12, HAGL thắng Hà Tĩnh 4-3-3."],
    ["ngày tháng", "HAGL thắng Hà Tĩnh ngày 21-12."],
    ["đội khác chen giữa", "Tối 22/12, HAGL thắng đội khiến Hà Tĩnh thua 1-0."],
    ["thắng mà tỉ số hòa", "Tối 22/12, HAGL thắng Hà Tĩnh 1-1."],
  ])("%s", (...[, body]) => {
    expect(lines(pairOfReports(body, body.replace("HAGL", "Hoàng Anh Gia Lai")))).toEqual([]);
  });

  it("không bài nào nói được ngày thì không nêu", () => {
    const body = "HAGL thắng Hà Tĩnh 1-0.";

    expect(lines(pairOfReports(body, body))).toEqual([]);
  });

  it("bài không nói ngày chỉ góp nguồn cho bài có ngày", () => {
    expect(lines(pairOfReports(HAGL_A, "HAGL thắng Hà Tĩnh 1-0."))).toEqual([HAGL_LINE]);
  });

  it("trận nữ cùng cặp đội không góp vào trận nam", () => {
    const women = report({ outlet: "BBC", lang: NewsLang.EN, title: "Arsenal edge Chelsea in WSL", body: "Arsenal beat Chelsea 2-1 on Tuesday." });
    const men = report({ outlet: "ESPN", lang: NewsLang.EN, title: "Arsenal see off Chelsea", body: "Arsenal beat Chelsea 2-1 on Tuesday." });

    expect(lines([women, men])).toEqual([]);
  });

  it("hai báo chép nhau chỉ đổi dấu câu và chữ hoa thì tính một nguồn", () => {
    const articles = pairOfReports(HAGL_A, `${HAGL_A.slice(0, -1).toUpperCase().slice(0, 1)}${HAGL_A.slice(1, -1)}!`);

    expect(lines(articles)).toEqual([]);
  });

  it("trận có trong FPL thì để FPL", () => {
    const fixture: PremierLeagueFixture = { id: 1, kickoff: new Date("2026-12-21T20:00:00Z"), finished: true, started: true, home: "Chelsea", away: "Aston Villa", homeScore: 0, awayScore: 2 };
    const body = "Rạng sáng 22/12, Aston Villa thắng Chelsea 2-0.";

    const articles = pairOfReports(body, body);

    expect(confirmFootballResults({ articles, window: WINDOW, fixtures: [fixture] })).toEqual([]);
  });
});

describe("hồ sơ", () => {
  it("chữ của báo vẫn gỡ tỉ số, khối kết quả đã xác nhận đứng riêng", () => {
    const reports = pairOfReports(HAGL_A, HAGL_B);
    const confirmedResults = confirm(reports);
    const stories = [buildStory(reports)];
    const dossier = buildFootballDossier({ date: DATE, edition: FootballEdition.MORNING, window: WINDOW, stories, fixtures: [], now: WINDOW.end, confirmedResults });
    const [news, confirmed] = dossier.sources;

    expect(news.text).not.toContain("1-0");
    expect(stripScores(HAGL_A)).not.toContain("1-0");
    expect(confirmed.title).toBe("Kết quả đã xác nhận");
    expect(confirmed.text).toContain("Hoàng Anh Gia Lai 1-0 Hồng Lĩnh Hà Tĩnh");
    expect(confirmed.text).toContain("Một, Hai");
  });
});

describe("bản sau không kể lại tỉ số bản trước đã nêu", () => {
  const results = confirm(pairOfReports(HAGL_A, HAGL_B));
  const [key] = results.map(confirmedMatchKey);

  it("khoá gồm cặp đội (không phân thứ tự) và ngày đá", () => {
    const [first] = results;

    expect(confirmedMatchKey({ ...first, home: first.away, away: first.home })).toBe(key);
    expect(confirmedMatchKey({ ...first, day: "01/01" })).not.toBe(key);
  });

  it("trận đã nêu thì loại, chưa nêu thì giữ", () => {
    expect(unreportedResults({ results, reported: [key] })).toEqual([]);
    expect(unreportedResults({ results, reported: ["khác"] })).toEqual(results);
    expect(unreportedResults({ results })).toEqual(results);
  });
});

describe("tên đội", () => {
  it.each([
    ["Thể Công - Viettel gặp SHB Đà Nẵng", ["the-cong", "da-nang"]],
    ["Công An TP.HCM gặp CLB Thành phố Đồng Nai", ["cahcm", "dong-nai"]],
    ["SL Nghệ An và CLB Thanh Hóa", ["slna", "thanh-hoa"]],
    ["Atalanta, Sevilla, RB Leipzig, Marseille", ["atalanta", "sevilla", "leipzig", "marseille"]],
    ["tuyển Thái Lan đấu đội tuyển Malaysia", ["thai-lan", "malaysia"]],
    ["David Villa đến thành phố Milan, du lịch Đà Nẵng và Thái Lan", []],
  ])("%s", (...[text, teams]) => {
    expect(detectFootballTeams(text)).toEqual(teams);
  });
});
