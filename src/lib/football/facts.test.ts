import { describe, expect, it } from "vitest";
import { buildFootballDossier, selectFootballStories, stripScores } from "./dossier";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { parseArticlePage } from "./feed-page";
import { footballNewsWindow, mergeFootballStories, toUsedStory, type UsedStory } from "./stories";

const DATE = "2026-12-23";
const WINDOW = footballNewsWindow({ date: DATE, edition: FootballEdition.EVENING });
let serial = 0;
const article = ({ title, ...over }: Partial<FootballArticle> & { title: string }): FootballArticle => {
  serial += 1;

  return { sourceId: "vnexpress", outlet: "VnExpress", lang: NewsLang.VI, title, summary: "", url: `https://vnexpress.net/f${serial}`, publishedAt: new Date("2026-12-23T03:00:00Z"), ...over };
};
const merge = (...articles: FootballArticle[]) => mergeFootballStories({ articles, window: WINDOW, used: [] });
const dossierText = (stories: ReturnType<typeof merge>) =>
  buildFootballDossier({ date: DATE, edition: FootballEdition.EVENING, window: WINDOW, stories, fixtures: [], now: new Date() }).sources.map((source) => source.text).join("\n");
const later = new Date("2026-12-23T09:00:00Z");

describe("1 không khẳng định trạng thái", () => {
  it.each(["Man Utd chính thức chiêu mộ Ivan Toney", "Man Utd cân nhắc chiêu mộ Ivan Toney", "Ruiz chia tay Brighton"])("%s", (title) => {
    const text = dossierText(merge(article({ title })));

    expect(text).toContain("Trạng thái: chưa phân loại.");
    expect(text).not.toMatch(/đã chính thức\.|tin đồn/);
  });
});

describe("2 tin đã dùng chỉ được gợi ý", () => {
  const [used] = merge(article({ title: "Man Utd cân nhắc chiêu mộ Ivan Toney" })).map(toUsedStory);
  const after = ({ title, entry = used }: { title: string; entry?: UsedStory }) => mergeFootballStories({ articles: [article({ title })], window: WINDOW, used: [entry] });

  it("cùng chủ thể thì giữ, kèm id và tít bản trước", () => {
    const stories = after({ title: "Ivan Toney từ chối gia nhập Man Utd" });
    const text = dossierText(stories);

    expect(stories[0].earlier).toEqual({ id: used.id, title: "Man Utd cân nhắc chiêu mộ Ivan Toney" });
    expect(text).toContain(`Có thể trùng bản trước: [${used.id}] Man Utd cân nhắc chiêu mộ Ivan Toney`);
    expect(text).not.toContain("chỉ nói phần");
  });

  it("dấu vết cũ không có id vẫn đọc được", () => {
    const legacy: UsedStory = { titles: used.titles, urls: used.urls, publishedAt: used.publishedAt, official: true };

    expect(after({ title: "Ivan Toney từ chối gia nhập Man Utd", entry: legacy })).toHaveLength(1);
    expect(dossierText(after({ title: "Ivan Toney từ chối gia nhập Man Utd", entry: legacy }))).toContain("Có thể trùng bản trước: Man Utd cân nhắc");
  });
});

describe("3 chỉ gộp khi chắc", () => {
  const body = "Tối 22/12, hai đội gặp nhau trên sân Pleiku.";

  it.each([
    ["Arsenal hạ Liverpool", "Liverpool hạ Arsenal"],
    ["HLV Amorim thắng trận ra mắt", "HLV Amorim nhận thất bại thứ ba"],
    ["Messi giúp Inter Miami thắng LAFC", "Messi giúp Argentina thắng Brazil"],
    ["Ronaldo ký tặng người hâm mộ", "Ronaldo gia nhập đội mới"],
    ["Barcelona thắng Real Madrid ở Siêu cúp", "Barcelona thắng Real Madrid ở La Liga"],
    ["Hải Phòng thắng Đà Nẵng", "Thanh Hóa thắng Bắc Ninh"],
    ["Bác sĩ riêng của Maradona lĩnh 10 năm tù", "Six members of Maradona's medical team guilty"],
    ["Aston Villa thắng Chelsea", "Chelsea cần chuyển nhượng gấp sau trận thua Aston Villa"],
  ].map(([first, second]) => ({ first, second })))("để rời: $first | $second", ({ first, second }) => {
    expect(merge(article({ title: first, body }), article({ title: second, body }))).toHaveLength(2);
  });

  it("cùng cặp đội và cùng ngày đấu đọc từ thân bài thì gộp", () => {
    const stories = merge(article({ title: "HAGL thắng sát nút Hà Tĩnh", body }), article({ title: "Pleiku mở hội khi Hà Tĩnh trắng tay trước HAGL", body: "Trận đấu rạng sáng 22.12 có nhiều cơ hội." }));

    expect(stories).toHaveLength(1);
  });

  it("cùng cặp đội khác ngày đấu thì để rời", () => {
    const stories = merge(article({ title: "HAGL thắng sát nút Hà Tĩnh", body }), article({ title: "Pleiku mở hội khi Hà Tĩnh trắng tay trước HAGL", body: "Trận lượt đi tối 20/12 rất căng." }));

    expect(stories).toHaveLength(2);
  });

  it("cùng người, cùng đội, cùng chủ đề thì gộp dù khác tiếng", () => {
    const stories = merge(
      article({ title: "Richarlison agrees to join Trabzonspor from Tottenham", lang: NewsLang.EN }),
      article({ title: "Sources: Richarlison verbally agrees to leave Tottenham for Trabzonspor", lang: NewsLang.EN }),
    );

    expect(stories).toHaveLength(1);
  });

  it("tối đa hai tin một cặp đội một ngày đấu trong 25 tin đầu", () => {
    const pair = ["Arsenal thắng Man Utd", "Keane trách Man Utd sau trận gặp Arsenal", "Arteta khen Arsenal trước Man Utd", "Haaland bất bình với Man Utd và Arsenal"]
      .map((title) => article({ title }));
    const surname = (index: number) => ["Zed", "abcdefghij"[index % 10], "klmnopqrst"[Math.floor(index / 10)]].join("");
    const filler = Array.from({ length: 24 }, (_, index) => article({ title: "Rovers sign " + surname(index), lang: NewsLang.EN }));
    const top = merge(...pair, ...filler).slice(0, 25);

    expect(top.filter((story) => story.title.includes("Arsenal"))).toHaveLength(2);
    expect(top).toHaveLength(25);
  });
});

describe("3 trần cặp đội đọc cả tóm tắt khi rõ ngày đấu", () => {
  const titles = ["HAGL thoát nhóm cuối bảng", "Pleiku mở hội cùng HAGL", "Jacintho giúp HAGL đổi vận", "Thầy trò HAGL ăn mừng"];
  const about = (summary: string) => merge(...titles.map((title) => article({ title, summary })));

  it("tít một đội nhưng tóm tắt nêu cặp và ngày thì chỉ giữ hai tin", () => {
    expect(about("Trận gặp Hà Tĩnh tối 22/12 rất căng.")).toHaveLength(2);
  });

  it("không rõ ngày thì không áp trần theo tóm tắt", () => {
    expect(about("Trận gặp Hà Tĩnh rất căng.")).toHaveLength(4);
  });
});

describe("4 từng bài có giờ và id", () => {
  const first = article({ title: "Man Utd cân nhắc chiêu mộ Ivan Toney" });
  const second = article({ title: "Ivan Toney từ chối chuyển nhượng tới Man Utd", outlet: "Dân trí", publishedAt: later });
  const [story] = merge(first, second);

  it("mới nhất trước, tít lấy bài mới nhất", () => {
    const text = dossierText([story]);
    const lines = text.split("\n").filter((line) => line.startsWith("[b"));

    expect(story.title).toBe(second.title);
    expect(lines.map((line) => line.slice(line.indexOf("]") + 2))).toEqual([
      "16:00 ngày 23/12 · Dân trí: Ivan Toney từ chối chuyển nhượng tới Man Utd.",
      "10:00 ngày 23/12 · VnExpress: Man Utd cân nhắc chiêu mộ Ivan Toney.",
    ]);
  });

  it("id tin và bài ổn định, không trùng nhau", () => {
    const [again] = merge(second, first);
    const ids = [story.id, ...story.articles.map((entry) => entry.id)];

    expect([again.id, ...again.articles.map((entry) => entry.id)]).toEqual(ids);
    expect(new Set(ids).size).toBe(3);
    expect(dossierText([story])).toContain(`Mã tin: ${story.id}`);
  });
});

describe("5 không gỡ nhầm", () => {
  it.each(["Nhóm 4: 9 đội thắng còn lại", "chỉ thắng 1-2 trận từ đầu mùa", "thắng đậm (Argentina 38 tuổi) ghi công", "đội thắng ba không thua trận nào"])("giữ: %s", (text) => {
    expect(stripScores(text)).toBe(text);
  });

  it("gỡ trọn cụm với tỷ số", () => {
    expect(stripScores("Chiến thắng duy nhất với tỷ số 2-0 trước Đồng Nai")).toBe("Chiến thắng duy nhất trước Đồng Nai");
  });
});

describe("6 đọc trang bài", () => {
  const sentence = "Đội chủ nhà kiểm soát bóng tốt hơn trong hiệp hai.";
  const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const parse = (html: string) => parseArticlePage({ html, url: "https://vnexpress.net/a.html" });
  const region = (body: string) => `<article class="fck_detail">${body}</article>`;

  it("dấu hiệu bỏ qua chỉ soi class và id", () => {
    const html = region(`<p><a href="/x" title="injury-related">${sentence}</a></p><div class="box-related"><p>Bài khác.</p></div>`);

    expect(parse(html).body).toBe(sentence);
  });

  it("ngày và thân chỉ lấy từ node loại bài báo", () => {
    const video = ld({ "@type": "VideoObject", datePublished: "2020-01-01T00:00:00Z", articleBody: "Video." });
    const news = ld({ "@type": "NewsArticle", datePublished: "2026-12-23T00:00:00Z" });
    const paragraph = `<p>${sentence}</p>`;
    const parsed = parse(video + news + region(paragraph));

    expect([parsed.publishedAt?.toISOString(), parsed.body]).toEqual(["2026-12-23T00:00:00.000Z", sentence]);
  });

  it("articleBody quá ngắn so với thân trang thì dùng thân trang", () => {
    const teaser = ld({ "@type": "NewsArticle", articleBody: "Đăng ký để đọc tiếp." });

    const paragraph = `<p>${sentence}</p>`;

    expect(parse(teaser + region(paragraph)).body).toBe(sentence);
  });
});

describe("7 lưới thô cho tập hài", () => {
  it.each(["Cựu tiền vệ đột tử trên sân", "Cầu thủ gặp tai nạn giao thông", "Hậu vệ tự tử", "Vợ cầu thủ sảy thai", "Tiền đạo bị tố bạo hành", "Player suffers cardiac arrest", "Fan stabbed before derby", "Cầu thủ đồng tính bị chế giễu"])(
    "chặn: %s",
    (title) => {
      expect(selectFootballStories({ stories: merge(article({ title })), edition: FootballEdition.COMEDY })).toEqual([]);
    },
  );
});
