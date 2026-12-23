import { describe, expect, it } from "vitest";
import { ARTICLE_MAX_CHARS, MAX_STORIES } from "./constants/news.constant";
import { buildFootballDossier, selectFootballStories } from "./dossier";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { parseArticlePage } from "./feed-page";
import { matchDayOf } from "./match-day";
import { footballNewsWindow, mergeFootballStories } from "./stories";

const DATE = "2026-12-23";
const WINDOW = footballNewsWindow({ date: DATE, edition: FootballEdition.EVENING });
let serial = 0;
const article = ({ title, ...over }: Partial<FootballArticle> & { title: string }): FootballArticle => {
  serial += 1;

  return { sourceId: "vnexpress", outlet: "VnExpress", lang: NewsLang.VI, title, summary: "", url: `https://vnexpress.net/m${serial}`, publishedAt: new Date("2026-12-23T03:00:00Z"), ...over };
};
const merge = (...articles: FootballArticle[]) => mergeFootballStories({ articles, window: WINDOW, used: [] });
const urlsOf = (stories: ReturnType<typeof merge>) => stories.flatMap((story) => story.articles.map((entry) => entry.url)).toSorted((left, right) => left.localeCompare(right));
const lettered = (index: number) => ["Zed", "abcdefghij"[index % 10], "klmnopqrst"[Math.floor(index / 10)]].join("");

describe("P1 không xoá tin vì trùng trận", () => {
  const report = "Tối 22/12, chủ nhà thắng 2-0.";

  it.each([
    [["Arsenal thắng Man Utd", "Man Utd và Arsenal tranh mua Osimhen", "Cầu thủ Man Utd bị treo giò trước Arsenal", "CĐV Man Utd ẩu đả với CĐV Arsenal", "Arsenal bán Havertz cho Man Utd"]],
    [["Man City và Man Utd cùng có nguy cơ xuống hạng", "Man Utd đàm phán mua hậu vệ Man City", "Man City kháng cáo, Man Utd lên tiếng"]],
  ])("chuyện khác giữa cùng hai đội để rời và còn đủ: %s", (titles) => {
    const articles = titles.map((title) => article({ title }));

    expect(merge(...articles)).toHaveLength(titles.length);
    expect(urlsOf(merge(...articles))).toEqual(articles.map((entry) => entry.url).toSorted((left, right) => left.localeCompare(right)));
  });

  it("tin khác chuyện vẫn rời dù thân bài nêu cùng ngày", () => {
    const stories = merge(
      article({ title: "Arsenal thắng Man Utd", body: report }),
      article({ title: "HLV Man Utd bị cấm chỉ đạo trước Arsenal", body: "Ngày 22/12, FA ra án." }),
      article({ title: "Arsenal mua Rashford của Man Utd", body: "Sáng 22/12, Arsenal công bố." }),
    );

    expect(stories).toHaveLength(3);
  });

  it("các bài tường thuật một trận thành một tin, không mất bài nào", () => {
    const articles = ["HAGL thoát nhóm cuối bảng", "Pleiku mở hội cùng HAGL", "Jacintho giúp HAGL thắng", "HAGL hạ Hà Tĩnh"]
      .map((title) => article({ title, summary: "Trận gặp Hà Tĩnh.", body: report }));
    const stories = merge(...articles);

    expect(stories).toHaveLength(1);
    expect(stories[0].articles).toHaveLength(4);
  });

  it("hai ngày liền nhau là một trận, cách hai ngày là hai trận", () => {
    const first = article({ title: "Arsenal thắng Man Utd", body: report });
    const lateNight = article({ title: "Man Utd thua Arsenal", body: "Rạng sáng 23/12, khách thắng 2-0." });
    const older = article({ title: "Arsenal hoà Man Utd", body: "Tối 20/12, tỉ số 1-1." });

    expect(merge(first, lateNight, older).map((story) => story.articles.length).toSorted((left, right) => left - right)).toEqual([1, 2]);
  });

  it("không rõ ngày thì để rời, tin thứ ba của cặp chỉ xếp xuống cuối", () => {
    const pair = ["Arsenal thắng Man Utd", "Keane trách Man Utd sau trận gặp Arsenal", "Arteta khen Arsenal trước Man Utd"].map((title) => article({ title }));
    const filler = Array.from({ length: 5 }, (_, index) => article({ title: "Rovers sign " + lettered(index), lang: NewsLang.EN }));
    const stories = merge(...pair, ...filler);

    expect(stories).toHaveLength(8);
    expect(stories.at(-1)?.title).toMatch(/Arsenal/);
  });
});

describe("P2 đủ chỗ cho tin lớn", () => {
  it("hồ sơ nhận 40 tin, thân bài cắt ở cuối câu", () => {
    const sentence = "Đội chủ nhà kiểm soát bóng tốt hơn trong hiệp hai. ";
    const html = `<article class="fck_detail"><p>${sentence.repeat(60)}</p></article>`;
    const { body } = parseArticlePage({ html, url: "https://vnexpress.net/a.html" });

    expect([MAX_STORIES, ARTICLE_MAX_CHARS]).toEqual([40, 1500]);
    expect(body.length).toBeLessThanOrEqual(ARTICLE_MAX_CHARS);
    expect(body.endsWith("hiệp hai.")).toBe(true);
  });

  it("các bài cùng nhân vật chính cộng điểm nhiều báo dù chưa gộp", () => {
    const filler = Array.from({ length: 45 }, (_, index) =>
      article({ title: "Rovers sign " + lettered(index), outlet: "BBC", lang: NewsLang.EN, publishedAt: new Date("2026-12-23T12:00:00Z") }));
    const related = [
      article({ title: "Gattuso hails Lazio trophy", outlet: "ESPN", lang: NewsLang.EN }),
      article({ title: "Gattuso praised for calm approach", outlet: "The Guardian", lang: NewsLang.EN }),
    ];
    const top = merge(...filler, ...related).slice(0, MAX_STORIES).map((story) => story.title);

    expect(top).toEqual(expect.arrayContaining(related.map((entry) => entry.title)));
  });

  it("tập hài bỏ bài nhạy cảm chứ không bỏ cả tin của trận", () => {
    const stories = merge(
      article({ title: "Arsenal thắng Man Utd", body: "Tối 22/12, chủ nhà thắng 3-2." }),
      article({ title: "Man Utd thua Arsenal", body: "Tối 22/12, khách thua 2-3 và một CĐV tử vong.", publishedAt: new Date("2026-12-23T04:00:00Z") }),
    );
    const [story] = selectFootballStories({ stories, edition: FootballEdition.COMEDY });

    expect([story.title, story.articles.length]).toEqual(["Arsenal thắng Man Utd", 1]);
  });
});

describe("p1 đối thủ khác và bài điểm tin", () => {
  it.each([
    ["Haaland ghi bàn giúp Man City thắng Everton", "Haaland ghi bàn giúp Man City thắng Fulham"],
    ["Quang Hải ghi bàn, CAHN thắng HAGL", "Quang Hải ghi bàn, CAHN thắng Hà Tĩnh"],
    ["Man Utd thua trận thứ 9 mùa này", "Man Utd thua trận thứ 10 mùa này"],
    ["Messi và Suarez cùng Inter Miami du đấu châu Á", "Messi, Suarez ghi bàn giúp Inter Miami vô địch"],
  ])("để rời: %s | %s", (first, second) => {
    expect(merge(article({ title: first }), article({ title: second }))).toHaveLength(2);
  });

  it.each([
    [["Tin chuyển nhượng: Man Utd hỏi mua Toney, Chelsea đàm phán Osimhen", "Man Utd cân nhắc chiêu mộ Ivan Toney", "Chelsea đàm phán chiêu mộ Osimhen"]],
    [["Man Utd want Toney, Osimhen joins Chelsea - Wednesday's gossip", "Osimhen signs for Chelsea", "Toney rejects Man Utd move"]],
    [["Điểm tin: Messi, Suarez rời Inter Miami, Haaland chấn thương", "Haaland chấn thương ở Man City", "Messi, Suarez cùng Inter Miami nhận giải"]],
  ])("bài điểm tin không làm cầu nối: %s", (titles) => {
    expect(merge(...titles.map((title) => article({ title })))).toHaveLength(3);
  });
});

describe("p2 ngày đấu", () => {
  it.each([
    ["Ngày 22/12/2026, hai đội gặp nhau.", "22/12"],
    ["Tối 22/12 họ thắng. Nhắc lại ngày 22/12.", "22/12"],
    ["Trận gặp Đồng Nai ngày 21/12, còn hôm nay 22/12 gặp Hà Tĩnh.", ""],
    ["Khai mạc ngày 2 - 21.1.2027.", ""],
  ])("%s", (body, day) => {
    expect(matchDayOf(article({ title: "x", body }))).toBe(day);
  });
});

describe("p3 đoạn thừa trong thân bài", () => {
  const sentence = "Đội chủ nhà kiểm soát bóng tốt hơn trong hiệp hai.";

  it.each(["Xem thêm: Man Utd thua Arsenal", "Subscribe and listen for everything you love about the Red Devils", "Follow Manchester United on BBC Sounds", "Transfers home page | Men's summer grades | Women's grades"])("bỏ: %s", (junk) => {
    const html = `<article class="fck_detail"><p>${sentence}</p><p>${junk}</p></article>`;

    expect(parseArticlePage({ html, url: "https://vnexpress.net/a.html" }).body).toBe(sentence);
  });
});

describe("định dạng hồ sơ giữ nguyên cho lát 4", () => {
  it("Mã tin, Báo đưa, Trạng thái rồi tới các bài", () => {
    const stories = merge(article({ title: "Arsenal thắng Man Utd", body: "Tối 22/12, chủ nhà thắng 3-2." }));
    const [source] = buildFootballDossier({ date: DATE, edition: FootballEdition.EVENING, window: WINDOW, stories, fixtures: [], now: new Date() }).sources;

    expect(source.text.split("\n").map((line) => line.slice(0, 7))).toEqual(["Mã tin:", "Báo đưa", "Trạng t", "[b" + stories[0].articles[0].id.slice(1, 6)]);
  });
});
