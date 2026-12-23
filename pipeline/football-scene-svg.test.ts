import { describe, expect, it } from "vitest";
import { FRAME_WIDTH, SAFE_BOTTOM } from "@/lib/football/constants/scene.constant";
import { planFootballScenes } from "@/lib/football/scenes";
import { match, scriptInput, season, timingsOf } from "../tests/fixtures/football-scene";
import { measureText } from "./football-scene-draw";
import { sceneLayers, subtitleIssues } from "./football-scene-svg";
import { thumbnailLayers } from "./football-thumbnail";

const LONG = "Huấn luyện viên trưởng xác nhận toàn bộ kế hoạch chuyển nhượng mùa đông của câu lạc bộ sẽ được xem xét lại từ đầu ".repeat(3);
const TEAM = "Wolverhampton Wanderers Football Club United";

function allScenes() {
  const input = scriptInput({
    title: LONG,
    stories: [
      { storyIds: ["t1"], headline: LONG, outlets: ["Thể thao và Văn hoá", "The Guardian", "VnExpress"], transfer: "tin-don" },
      { storyIds: ["t2"], headline: LONG, outlets: ["BBC"], transfer: "da-xong" },
    ],
    results: [match({ home: TEAM, away: TEAM, homeScore: 10, awayScore: 0 }), match({ home: "Arsenal", away: "Chelsea", homeScore: 0, awayScore: 0, id: 2 })],
    upcoming: [{ id: 3, kickoff: new Date("2026-12-24T12:00:00Z"), finished: false, started: false, home: TEAM, away: TEAM, homeScore: null, awayScore: null }],
    fixtures: season(100),
    segments: [
      ...scriptInput().segments,
      { kind: "ket-qua", storyIds: [], text: "Kết quả." },
      { kind: "lich-dau", storyIds: [], text: "Lịch." },
      { kind: "tin", storyIds: ["t2"], text: "Tin hai." },
    ],
  });
  const timings = timingsOf({ seconds: [12, 20, 5, 40, 12, 10], text: LONG });

  return { input, scenes: planFootballScenes({ input, timings }) };
}

describe("AC-8 hình bản tin", () => {
  it("mọi loại cảnh: chữ dài tự co, không tràn khung, không đè vùng phụ đề", () => {
    const { scenes } = allScenes();
    const kinds = new Set(scenes.map((scene) => scene.kind));

    expect(kinds.size).toBe(8);
    for (const scene of scenes) {
      for (const layer of sceneLayers(scene)) {
        expect(layer.box.x).toBeGreaterThanOrEqual(0);
        expect(layer.box.x + layer.box.width).toBeLessThanOrEqual(FRAME_WIDTH);
        expect(layer.box.y + layer.box.height).toBeLessThanOrEqual(SAFE_BOTTOM);
        layer.texts.forEach((text) => expect(measureText(text)).toBeLessThanOrEqual(text.maxWidth + 1));
      }
    }
  });

  it("không ảnh, không logo ngoài: SVG không nhúng image hay URL", () => {
    const svg = allScenes().scenes.flatMap((scene) => sceneLayers(scene).map((layer) => layer.body)).join("");

    expect(svg).not.toMatch(/<image|href=|https?:/);
  });

  it("phụ đề quá 2 dòng bị QC bắt", () => {
    expect(subtitleIssues([{ start: 0, end: 2, text: "Câu ngắn." }])).toEqual([]);
    expect(subtitleIssues([{ start: 0, end: 2, text: LONG }])).not.toEqual([]);
  });

  it("thumbnail lấy chữ từ tít tin nặng nhất, không thêm khẳng định", () => {
    const layers = thumbnailLayers(allScenes().input);
    const texts = layers.flatMap((layer) => layer.texts);
    const words = texts.map((text) => text.text).join(" ");

    expect(words).toContain("TIN ĐỒN");
    expect(words).toContain("HUẤN LUYỆN VIÊN");
    texts.forEach((text) => expect(measureText(text)).toBeLessThanOrEqual(text.maxWidth + 1));
  });
});
