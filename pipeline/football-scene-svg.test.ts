import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { FRAME_WIDTH, SAFE_BOTTOM } from "@/lib/football/constants/scene.constant";
import { SCENE_FONT_FILES } from "@/lib/football/constants/scene-style.constant";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import { planFootballScenes } from "@/lib/football/scenes";
import { artLayers } from "./football-art";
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

    expect(kinds.size).toBeGreaterThanOrEqual(8);
    for (const scene of scenes) {
      for (const layer of sceneLayers(scene)) {
        expect(layer.box.x).toBeGreaterThanOrEqual(0);
        expect(layer.box.x + layer.box.width).toBeLessThanOrEqual(FRAME_WIDTH);
        expect(layer.box.y + layer.box.height).toBeLessThanOrEqual(SAFE_BOTTOM);
        layer.texts.forEach((text) => expect(measureText(text)).toBeLessThanOrEqual(text.maxWidth + 1));
      }
    }
  });

  it("dấu tiếng Việt không bị cắt: nét vẽ của mỗi lớp nằm trong khung lớp", () => {
    const fontFiles = SCENE_FONT_FILES.map((file) => path.resolve(file));
    const font = { fontFiles, loadSystemFonts: false };
    const clipped = allScenes().scenes.flatMap(sceneLayers).filter(({ body, box }) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${body}</svg>`;
      const ink = new Resvg(svg, { font }).getBBox();
      const above = ink !== undefined && ink.y < box.y - 1;
      const below = ink !== undefined && ink.y + ink.height > box.y + box.height + 1;

      return above || below;
    });

    expect(clipped.map((layer) => layer.texts.map((text) => text.text).join(" | "))).toEqual([]);
  });

  it("mọi kiểu hình minh hoạ đều vẽ được trong khung, dấu không bị cắt", () => {
    const art = { teams: ["chelsea", "viet-nam"], from: "tottenham", to: "chelsea", dashed: true, figure: { value: "38,83", unit: "điểm" }, date: { day: 28, month: 12, year: 2026 }, rank: { from: 107, to: 99 }, quote: "bàn tay đen" };
    const box = { x: 180, y: 320, width: 1200, height: 420 };
    const fontFiles = SCENE_FONT_FILES.map((file) => path.resolve(file));
    const font = { fontFiles, loadSystemFonts: false };

    for (const kind of Object.values(FootballSceneKind)) {
      for (const layer of artLayers({ kind, frame: { art, box, accent: "#88bbff" } })) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${layer.body}</svg>`;
        const ink = new Resvg(svg, { font }).getBBox();

        expect(layer.box.y + layer.box.height).toBeLessThanOrEqual(SAFE_BOTTOM);
        expect(layer.box.x).toBeGreaterThanOrEqual(0);
        expect(ink === undefined || (ink.y >= layer.box.y - 2 && ink.y + ink.height <= layer.box.y + layer.box.height + 2), `${kind} ${layer.texts.map((text) => text.text).join(" ")}`).toBe(true);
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
