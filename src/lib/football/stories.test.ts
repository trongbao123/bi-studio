import { describe, expect, it } from "vitest";
import { SLOT_HOURS } from "./constants/script.constant";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { footballNewsWindow, mergeFootballStories, toUsedStory, type UsedStory } from "./stories";
import { detectFootballTeams } from "./teams";

const WINDOW = { start: new Date("2026-12-22T23:00:00Z"), end: new Date("2026-12-23T13:00:00Z") };
let serial = 0;
const article = ({ title, ...over }: Partial<FootballArticle> & { title: string }): FootballArticle => {
  serial += 1;
  const lang = over.lang ?? NewsLang.VI;
  const outlet = over.outlet ?? (lang === NewsLang.VI ? "VnExpress" : "BBC");

  return { sourceId: outlet, outlet, lang, title, summary: "", url: `https://vnexpress.net/${serial}`, publishedAt: new Date("2026-12-23T03:00:00Z"), ...over };
};
const vi = (title: string) => article({ title });
const en = (title: string) => article({ title, lang: NewsLang.EN });
const merge = (...articles: FootballArticle[]) => mergeFootballStories({ articles, window: WINDOW, used: [] });
const mergeAfter = ({ articles, used }: { articles: FootballArticle[]; used: UsedStory[] }) => mergeFootballStories({ articles, window: WINDOW, used });

describe("tên đội", () => {
  it.each(["MU thua", "M.U thua", "M.U. thua", "Man Utd thua", "Man United thua", "Manchester United thua"])("%s", (title) => {
    expect(detectFootballTeams(title)).toEqual(["man-utd"]);
  });

  it("chữ mu thường không phải đội, Man City là đội khác", () => {
    expect(detectFootballTeams("mù mịt, mu bàn chân")).toEqual([]);
    expect(detectFootballTeams("Man City gặp Manchester City")).toEqual(["man-city"]);
  });
});

describe("AC-2 gộp tin", () => {
  it.each([
    ["Man Utd cân nhắc chiêu mộ Ivan Toney", "Man Utd consider move for England striker Toney"],
  ].map(([vietnamese, english]) => ({ vietnamese, english })))("Việt và Anh cùng sự kiện: $vietnamese", ({ vietnamese, english }) => {
    const stories = merge(vi(vietnamese), en(english));

    expect(stories).toHaveLength(1);
    expect(stories[0].outlets).toEqual(["VnExpress", "BBC"]);
  });

  it.each([
    ["Man Utd cân nhắc chiêu mộ Ivan Toney", "Man Utd muốn chiêu mộ Ollie Watkins"],
    ["Messi lập hat-trick trận chia tay Tevez", "Messi hé lộ tương lai tại Inter Miami"],
    ["Arsenal thắng Man Utd ở lượt đi", "Arsenal thắng Man Utd ở lượt về"],
    ["Arsenal beat Liverpool in first leg", "Arsenal beat Liverpool in second leg"],
    ["Aston Villa thắng Chelsea", "Arsenal thắng Man Utd"],
    ["Man Utd thua Arsenal", "Man Utd cân nhắc chiêu mộ Ivan Toney"],
    ["Phản ứng của HLV Pochettino khi Man Utd đứng cuối bảng", "Man Utd cân nhắc sa thải HLV Pochettino"],
    ["January transfer needs for all 20 Premier League teams", "January transfer needs for all 14 women's Super League teams"],
    ["Đội tuyển Việt Nam công bố danh sách tập trung", "Đội tuyển U23 nữ Việt Nam công bố danh sách tập trung"],
    ["Ronaldo bị từ chối bàn thắng thứ 992, Al Nassr tiến vào chung kết", "Hành trình cận kề 1.000 bàn thắng của Ronaldo"],
  ].map(([first, second]) => ({ first, second })))("hai tin khác nhau: $first | $second", ({ first, second }) => {
    expect(merge(vi(first), vi(second))).toHaveLength(2);
  });

  it("feed lặp cùng một đường dẫn chỉ tính một bài", () => {
    const [story] = merge(article({ title: "Kerr rejoins Chelsea", url: "https://www.bbc.co.uk/k" }), article({ title: "Kerr rejoins Chelsea", url: "https://www.bbc.co.uk/k" }));

    expect(story.articles).toHaveLength(1);
  });

  it("xếp tin nhiều báo lên trước, rồi tin mới hơn", () => {
    const stories = merge(
      article({ title: "Ruiz chia tay Brighton", publishedAt: new Date("2026-12-23T01:00:00Z") }),
      article({ title: "Haaland chấn thương", publishedAt: new Date("2026-12-23T05:00:00Z") }),
      vi("Man Utd cân nhắc chiêu mộ Ivan Toney"),
      en("Man Utd consider move for Toney"),
    );

    expect(stories.map((s) => s.title)).toEqual(["Man Utd cân nhắc chiêu mộ Ivan Toney", "Haaland chấn thương", "Ruiz chia tay Brighton"]);
  });

  it("chỉ lấy bài trong cửa sổ, tính cả hai mép", () => {
    const stories = merge(
      article({ title: "Arsenal A", publishedAt: new Date("2026-12-22T22:59:59Z") }),
      article({ title: "Chelsea B", publishedAt: WINDOW.start }),
      article({ title: "Liverpool C", publishedAt: WINDOW.end }),
      article({ title: "Everton D", publishedAt: new Date("2026-12-23T13:00:01Z") }),
    );

    expect(stories.map((s) => s.title).sort()).toEqual(["Chelsea B", "Liverpool C"]);
  });

  it("bỏ tin bản trước đã dùng khi trùng câu chữ", () => {
    const [before] = merge(vi("Man Utd cân nhắc chiêu mộ Ivan Toney"));
    const again = mergeAfter({ articles: [vi("Man Utd cân nhắc chiêu mộ Ivan Toney")], used: [toUsedStory(before)] });

    expect(again).toEqual([]);
  });

});

describe("AC-2 cửa sổ tin", () => {
  const iso = (window: { start: Date; end: Date }) => [window.start.toISOString(), window.end.toISOString()];

  it("bản sáng và tối lùi 14 giờ từ mốc giờ VN", () => {
    const date = "2026-12-22";

    expect(iso(footballNewsWindow({ date, edition: FootballEdition.MORNING }))).toEqual(["2026-12-21T09:00:00.000Z", "2026-12-21T23:00:00.000Z"]);
    expect(iso(footballNewsWindow({ date, edition: FootballEdition.EVENING }))).toEqual(["2026-12-21T21:00:00.000Z", "2026-12-22T11:00:00.000Z"]);
  });

  it("khung trước bị bỏ thì nối từ bản gần nhất, tối đa 26 giờ", () => {
    const since = (last: string) => iso(footballNewsWindow({ date: "2026-12-22", edition: FootballEdition.MORNING, lastEditionAt: new Date(last) }))[0];

    expect(since("2026-12-21T01:00:00Z")).toBe("2026-12-21T01:00:00.000Z");
    expect(since("2026-12-18T01:00:00Z")).toBe("2026-12-20T21:00:00.000Z");
    expect(since("2026-12-21T13:00:00Z")).toBe("2026-12-21T09:00:00.000Z");
  });

  it("tập hài lấy 4 ngày", () => {
    expect(iso(footballNewsWindow({ date: "2026-12-22", edition: FootballEdition.COMEDY }))[0]).toBe("2026-12-18T11:00:00.000Z");
  });

  it("giờ phát ghi trong prompt khớp mốc khung", () => {
    for (const edition of Object.values(FootballEdition)) {
      const { end } = footballNewsWindow({ date: "2026-12-22", edition });

      expect(new Date(`2026-12-22T${SLOT_HOURS[edition]}:00+07:00`)).toEqual(end);
    }
  });

  it("ngày sai định dạng thì báo lỗi", () => {
    expect(() => footballNewsWindow({ date: "22/12/2026", edition: FootballEdition.MORNING })).toThrow();
  });
});
