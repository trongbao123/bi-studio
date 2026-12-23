import { describe, expect, it } from "vitest";
import { scriptInput, timingsOf } from "../../../tests/fixtures/football-scene";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { sceneFacts, transferMove } from "./scene-facts";
import type { FootballSceneStory } from "./scene-input";
import { planFootballScenes, type FootballScene } from "./scenes";
import { detectFootballTeams } from "./teams";

const RICH = [
  "Theo BBC, Chelsea và Arsenal cùng bước vào vòng đấu này.",
  "Phút 49, tiền đạo dứt điểm mở tỉ số trong hiệp hai.",
  "Đội được cộng 38,83 điểm và nhảy từ 107 lên 99 trên bảng FIFA.",
  "Cửa đăng ký mở từ ngày 28 tháng 12 năm nay.",
  "Huấn luyện viên Mauricio Pochettino có thể bị sa thải.",
  "Tiền đạo Benjamin Sesko chấn thương, phải nghỉ dài.",
  "Tòa án đã đưa ra phán quyết về vụ việc.",
  "Lazio giành Siêu cúp Italy và đăng quang đầy thuyết phục.",
  "Phía câu lạc bộ gọi đó là \"bàn tay đen\" chống lại họ.",
  "Người hâm mộ đang chờ thêm thông tin.",
].join(" ");

const story = (overrides: Partial<FootballSceneStory> = {}): FootballSceneStory => ({
  storyIds: ["t1"], headline: "Chelsea và Arsenal trước vòng đấu lớn", outlets: ["BBC"], transfer: "khong-phai", region: "anh", ...overrides,
});

function planStory({ text, seconds = 70, pick = story() }: { text: string; seconds?: number; pick?: FootballSceneStory }): FootballScene[] {
  const segments = [{ kind: "tin", storyIds: ["t1"], text }];
  const input = scriptInput({ segments, stories: [pick] });
  const timings = timingsOf({ seconds: [seconds], text });
  timings[0].cues = text.split(/(?<=\.)\s+/).map((sentence, at, all) => ({ start: (at * seconds) / all.length, end: ((at + 1) * seconds) / all.length, text: sentence }));

  return planFootballScenes({ input, timings });
}

const shownTeams = (scenes: FootballScene[]) => scenes.flatMap((scene) => [...scene.art.teams, scene.art.from, scene.art.to].filter((team) => team !== undefined));

describe("hình không bịa đội, số, hướng chuyển nhượng", () => {
  it("chỉ hiện đội mà đoạn hoặc tít nêu", () => {
    const named = detectFootballTeams(`${story().headline} ${RICH}`);

    expect(shownTeams(planStory({ text: RICH })).filter((team) => !named.includes(team))).toEqual([]);
  });

  it("đoạn không nêu đội nào thì không có áo đấu", () => {
    const pick = story({ headline: "Chuyện hậu trường trước ngày nghỉ" });
    const scenes = planStory({ text: "Ban tổ chức họp kín. Mọi người chờ thông báo. Chưa có gì mới.", seconds: 30, pick });

    expect(shownTeams(scenes)).toEqual([]);
  });

  it("mọi con số và ngày trên hình đều có trong đoạn", () => {
    const scenes = planStory({ text: RICH });
    const figures = scenes.flatMap((scene) => (scene.art.figure ? scene.art.figure.value.split(" đến ") : []));
    const dates = scenes.flatMap((scene) => (scene.art.date ? [`${scene.art.date.day} tháng ${scene.art.date.month}`] : []));
    const ranks = scenes.flatMap((scene) => (scene.art.rank ? [scene.art.rank.from, scene.art.rank.to] : []));

    expect(figures.length + dates.length + ranks.length).toBeGreaterThan(0);
    [...figures, ...dates, ...ranks.map(String)].forEach((shown) => expect(RICH).toContain(shown));
  });

  it("không có số thì không dựng số", () => {
    const scenes = planStory({ text: "Ban tổ chức họp kín. Mọi người chờ thông báo.", seconds: 20 });

    expect(scenes.filter((scene) => scene.art.figure || scene.art.date || scene.art.rank)).toEqual([]);
  });

  it.each([
    ["Theo VnExpress, Manchester United đã đưa tiền đạo Toney vào danh sách chiêu mộ.", { to: "man-utd" }],
    ["Richarlison đã đồng ý rời Tottenham để sang Trabzonspor.", { from: "tottenham" }],
    ["Tiền đạo người Úc đã trở lại Chelsea.", { to: "chelsea" }],
    ["Chelsea đã ký lại với Sam Kerr.", { to: "chelsea" }],
    ["Anh rời Liverpool sang Juventus trong tháng 1.", { from: "liverpool", to: "juventus" }],
    ["Watkins nói anh không định trở lại Chelsea.", null],
    ["Toney đang khoác áo một đội ở Saudi Arabia.", null],
    ["Chelsea đang đứng thứ 10, Tottenham thứ 12.", null],
  ])("hướng chuyển nhượng chỉ theo lời đoạn: %s", (text, move) => {
    expect(transferMove(text)).toEqual(move);
  });

  it("tin không phải chuyển nhượng thì không có áo bay", () => {
    const scenes = planStory({ text: "Đội bóng đã trở lại Chelsea sau chuyến tập huấn.", seconds: 8 });

    expect(scenes.filter((scene) => scene.kind === FootballSceneKind.TRANSFER)).toEqual([]);
  });

  it("tin đồn chuyển nhượng: áo bay nét đứt, mọi cảnh ghi nhãn và báo", () => {
    const pick = story({ headline: "Tin đồn: Man Utd cân nhắc chiêu mộ Ivan Toney", transfer: "tin-don", unconfirmed: true });
    const scenes = planStory({ text: "Theo BBC, Manchester United đang cân nhắc chiêu mộ Toney. Chưa có gì ngã ngũ.", seconds: 16, pick });

    expect(scenes.some((scene) => scene.kind === FootballSceneKind.TRANSFER)).toBe(true);
    scenes.filter((scene) => scene.kind === FootballSceneKind.TRANSFER).forEach((scene) => expect(scene.art.dashed).toBe(true));
    scenes.filter((scene) => scene.kind !== FootballSceneKind.CHAPTER).forEach((scene) => {
      expect(scene.badge).toBe("TIN ĐỒN");
      expect(scene.note).toContain("BBC");
      expect(scene.title).not.toContain("Tin đồn:");
    });
  });

  it("nhận số, ngày, thứ hạng, câu trích", () => {
    const facts = sceneFacts("Đội nhảy từ 107 lên 99, được 38,83 điểm, mở cửa ngày 28 tháng 12, giá từ 40 đến 50 triệu euro, gọi là \"bàn tay đen\".");

    expect(facts.rank).toEqual({ from: 107, to: 99 });
    expect(facts.figure).toEqual({ value: "40 đến 50", unit: "triệu euro" });
    expect(facts.date).toEqual({ day: 28, month: 12 });
    expect(facts.quote).toBe("bàn tay đen");
  });
});

describe("chữ và nhịp hình", () => {
  it("không còn cảnh chép lời đọc: ngoài tít tối đa 12 từ mỗi cảnh", () => {
    for (const scene of planStory({ text: RICH })) {
      const art = [scene.art.quote, scene.art.figure?.value, scene.art.figure?.unit, scene.body].filter(Boolean).join(" ");

      expect(art.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(12);
      expect(art.length === 0 || !RICH.split(/(?<=\.)\s+/).includes(art)).toBe(true);
    }
  });

  it("hai cảnh liền nhau khác kiểu hình; 60 giây bất kỳ có ít nhất 5 kiểu", () => {
    const scenes = planStory({ text: RICH });
    scenes.slice(1).forEach((scene, at) => expect(scene.kind).not.toBe(scenes[at].kind));
    for (const from of scenes.filter((scene) => scene.start <= 10)) {
      const window = scenes.filter((scene) => scene.start >= from.start && scene.start < from.start + 60);

      expect(new Set(window.map((scene) => scene.kind)).size).toBeGreaterThanOrEqual(5);
    }
  });

  it("đổi mảng thì có cảnh chuyển ngắn và đổi màu", () => {
    const segments = [
      { kind: "tin", storyIds: ["t1"], text: "Giải trong nước sôi động." },
      { kind: "tin", storyIds: ["t2"], text: "Bên nước Anh cũng vậy." },
    ];
    const stories = [story({ region: "viet-nam", headline: "Giải trong nước" }), story({ storyIds: ["t2"], region: "anh", headline: "Giải ngoại quốc" })];
    const scenes = planFootballScenes({ input: scriptInput({ segments, stories }), timings: timingsOf({ seconds: [14, 14] }) });
    const chapters = scenes.filter((scene) => scene.kind === FootballSceneKind.CHAPTER);

    expect(chapters.map((scene) => scene.body)).toEqual(["VIỆT NAM", "ANH"]);
    chapters.forEach((scene) => expect(scene.end - scene.start).toBeLessThanOrEqual(2));
    expect(new Set(chapters.map((scene) => scene.theme)).size).toBe(2);
  });

  it("đội chính quyết định màu; tin tòa án dùng màu trầm và búa", () => {
    const court = story({ headline: "Tòa tuyên án ê-kíp y tế", region: "khac", court: true, sensitivity: "rat-nhay-cam" });
    const scenes = planStory({ text: "Tòa án đã kết tội sáu người. Họ vẫn có quyền kháng cáo.", seconds: 14, pick: court });
    const club = planStory({ text: "Chelsea ra sân tối nay.", seconds: 8, pick: story({ headline: "Chelsea ra sân" }) });

    expect(scenes.some((scene) => scene.kind === FootballSceneKind.GAVEL)).toBe(true);
    expect(club.at(-1)?.theme).not.toBe(scenes.at(-1)?.theme);
  });
});
