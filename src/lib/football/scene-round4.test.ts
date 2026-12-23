import { describe, expect, it } from "vitest";
import { scriptInput, timingsOf } from "../../../tests/fixtures/football-scene";
import { TEAM_KITS } from "./constants/team-kits.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { themeColors } from "./scene-colors";
import type { FootballSceneStory, FootballScriptInput } from "./scene-input";
import { planFootballScenes, type FootballScene } from "./scenes";

const story = (headline: string): FootballSceneStory => ({ storyIds: ["t1"], headline, outlets: ["BBC"], transfer: "khong-phai" });

function plan({ sentences, headline, kind = "tin", extra = {} }: { sentences: string[]; headline: string; kind?: string; extra?: Partial<FootballScriptInput> }) {
  const segments = [{ kind, storyIds: ["t1"], text: sentences.join(" ") }];
  const input = scriptInput({ segments, stories: [story(headline)], ...extra });
  const timings = timingsOf({ seconds: [sentences.length * 6] });
  timings[0].cues = sentences.map((text, at) => ({ start: at * 6, end: (at + 1) * 6, text }));

  return planFootballScenes({ input, timings });
}

const teamSets = (scenes: FootballScene[]) => scenes.map((scene) => scene.art.teams.toSorted().join("+")).filter(Boolean);

describe("áo đang hiện là đội câu đang đọc nêu", () => {
  it("câu nêu hai đội không gặp nhau: mỗi vế hiện đội của vế đó", () => {
    const scenes = plan({ headline: "Cuộc đua ở tốp đầu", sentences: ["Vòng này đáng nói.", "Nam Định vẫn chễm chệ trên đỉnh, Công an Hà Nội bám ngay sau và còn đá ít hơn."] });
    const last = scenes.filter((scene) => scene.art.teams.length > 0).at(-1);

    expect(teamSets(scenes)).toContain("nam-dinh");
    expect(last?.art.teams).toEqual(["cahn"]);
  });

  it("đội ngoài danh sách chính (Espanyol) vẫn ra đúng áo", () => {
    const scenes = plan({ headline: "Man Utd tìm tiền đạo", sentences: ["Man Utd đang hỏi mua.", "Phía Espanyol tin sẽ giữ được người."] });

    expect(scenes.at(-1)?.art.teams).toEqual(["espanyol"]);
  });

  it("lời kết nêu lịch: hiện đúng từng cặp", () => {
    const sentences = ["Ngày 26, Đồng Nai đá bù gặp Công an TP HCM, còn Ipswich tiếp Brentford.", "Hẹn gặp lại cả nhà."];
    const scenes = plan({ kind: "ket", headline: "Lịch", sentences });

    expect(teamSets(scenes)).toEqual(expect.arrayContaining(["cahcm+dong-nai", "brentford+ipswich"]));
  });

  it("câu không nêu đội nào: chỉ đội chính của tin", () => {
    const scenes = plan({ headline: "HAGL thắng Hà Tĩnh", sentences: ["HAGL thắng Hà Tĩnh.", "Khoá mới thay có khác.", "Ai cũng vui ra mặt."] });
    const quiet = scenes.filter((scene) => scene.start >= 6);

    expect(teamSets(quiet).filter((teams) => teams !== "hagl")).toEqual([]);
  });

  it("đội chỉ được nhắc như đối thủ thì không thành đội của tin", () => {
    const sentences = ["Hai cầu thủ hồi phục chậm hơn dự kiến.", "Anh sẽ lỡ lượt trận gặp Inter Milan và Lens.", "Ai cũng sốt ruột chờ."];
    const scenes = plan({ headline: "Tiền đạo hồi phục chậm", sentences });
    const outside = scenes.filter((scene) => scene.start < 6 || scene.start >= 12);

    expect(teamSets(outside)).toEqual([]);
  });
});

describe("số lớn: biệt danh và số viết bằng chữ", () => {
  const figures = (sentences: string[]) => plan({ headline: "Vòng đấu", sentences }).flatMap((scene) => (scene.art.figure ? [scene.art.figure] : []));

  it("biệt danh của đội đã nêu trong đoạn", () => {
    expect(figures(["HAGL vừa thắng.", "Đội bóng phố núi lên hạng 10 với 13 điểm."])).toContainEqual({ value: "13", unit: "điểm", team: "hagl" });
  });

  it("số viết bằng chữ khi rõ đội", () => {
    expect(figures(["Chuyện bên Italy.", "Lazio cũng đang hơn Inter năm điểm ở Serie A."])).toContainEqual({ value: "5", unit: "điểm", team: "lazio" });
  });

  it.each([
    "Ba điểm này đưa Ninh Bình lên thứ ba, hơn CLB Hà Nội một điểm.",
    "Công an Hà Nội còn đá ít hơn một trận.",
    "Đội bóng phố núi lên hạng 10 với 13 điểm.",
  ])("không chắc thì thôi: %s", (sentence) => {
    expect(figures(["Chuyện vòng này.", sentence])).toEqual([]);
  });
});

describe("nền sáng, tươi, chữ trắng vẫn đọc được", () => {
  const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const luminance = (hex: string) => {
    const [red, green, blue] = channels(hex).map((channel) => (channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const saturation = (hex: string) => (Math.max(...channels(hex)) - Math.min(...channels(hex))) / Math.max(...channels(hex));

  it("mọi màu đội: nền đủ sáng, đậm sắc, tương phản từ 6:1; không ra nâu đất", () => {
    const dull = Object.values(TEAM_KITS).filter((kit) => {
      const { bottom } = themeColors(kit.primary);
      const [red, green, blue] = channels(bottom);
      const brown = red > green && green > blue * 1.3;

      return luminance(bottom) < 0.09 || luminance(bottom) > 0.125 || saturation(bottom) < 0.6 || brown;
    });

    expect(dull.map((kit) => kit.name)).toEqual([]);
  });
});

describe("bóng và đèn sân chỉ khi không còn gì khác", () => {
  it("tin có đội: không cảnh trung tính nào", () => {
    const plain = ["Chuyện còn dài.", "Ai cũng chờ.", "Không khí rất vui.", "Mọi người bàn tán.", "Hồi sau sẽ rõ.", "Cứ từ từ xem.", "Rồi sẽ biết."];
    const scenes = plan({ headline: "Chelsea có tin mới", sentences: ["Chelsea vừa thông báo.", ...plain] });
    const neutral = scenes.filter((scene) => scene.kind === FootballSceneKind.BALL || scene.kind === FootballSceneKind.STADIUM);

    expect(neutral).toEqual([]);
  });
});

describe("tranh minh hoạ tuỳ chọn", () => {
  const sentences = ["Chelsea vừa thông báo.", "Chuyện còn dài.", "Ai cũng chờ.", "Không khí rất vui.", "Mọi người bàn tán.", "Hồi sau sẽ rõ.", "Cứ từ từ xem."];
  const drawn = (scenes: FootballScene[]) => scenes.filter((scene) => scene.kind === FootballSceneKind.ILLUSTRATION);

  it("tin có tranh: 2-3 cảnh tranh, xen kẽ, giữ nhãn và tít", () => {
    const scenes = plan({ headline: "Chelsea có tin mới", sentences, extra: { illustrations: [{ storyId: "t1", file: "/tmp/tranh.png" }] } });
    const shown = drawn(scenes);

    expect(shown.length).toBeGreaterThanOrEqual(2);
    expect(shown.length).toBeLessThanOrEqual(3);
    shown.forEach((scene) => expect(scene).toMatchObject({ illustration: "/tmp/tranh.png", title: "Chelsea có tin mới" }));
    shown.forEach((scene) => expect(scene.badge).not.toBe(""));
    scenes.slice(1).forEach((scene, at) => expect(scene.kind === FootballSceneKind.ILLUSTRATION && scenes[at].kind === FootballSceneKind.ILLUSTRATION).toBe(false));
  });

  it("không có tranh hay tranh của tin khác: như cũ", () => {
    expect(drawn(plan({ headline: "Chelsea", sentences }))).toEqual([]);
    expect(drawn(plan({ headline: "Chelsea", sentences, extra: { illustrations: [{ storyId: "khac", file: "/tmp/tranh.png" }] } }))).toEqual([]);
  });
});
