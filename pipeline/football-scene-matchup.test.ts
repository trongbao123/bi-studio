import { describe, expect, it } from "vitest";
import { planFootballScenes } from "@/lib/football/scenes";
import { scriptInput, timingsOf } from "../tests/fixtures/football-scene";
import { parseRenderInput } from "./football-render-input";
import { sceneLayers } from "./football-scene-svg";
import { thumbnailLayers } from "./football-thumbnail";

const MATCH = {
  home: "Hoàng Anh Gia Lai", away: "Hà Tĩnh", homeScore: 1, awayScore: 1, kickoff: new Date("2026-12-22T05:00:00Z"),
  league: "Cúp Quốc gia", sources: ["VnExpress", "Tuổi Trẻ"], venueKnown: false, penalties: { home: 4, away: 3 },
};

const wordsOf = (layers: { texts: { text: string }[] }[]) => layers.flatMap((layer) => layer.texts.map((text) => text.text)).join(" | ");

const scoreWords = (venueKnown: boolean) => {
  const segments = [{ kind: "tin", storyIds: ["t1"], text: "Hoàng Anh Gia Lai đã gặp Hà Tĩnh." }];
  const stories = [{ storyIds: ["t1"], headline: "HAGL đi tiếp", outlets: ["VnExpress"], transfer: "khong-phai" }];
  const input = scriptInput({ segments, stories, confirmedResults: [{ ...MATCH, venueKnown }] });
  const [first] = planFootballScenes({ input, timings: timingsOf({ seconds: [6] }) });

  return wordsOf(sceneLayers(first));
};

describe("bảng tỉ số lớn", () => {
  it("in ngày, không in giờ; luân lưu ghi riêng; chưa rõ sân thì không ghi sân nhà", () => {
    const words = scoreWords(false);

    expect(words).toContain("1 - 1");
    expect(words).toContain("Luân lưu 4 - 3");
    expect(words).toContain("22/12");
    expect(words).not.toMatch(/\d{1,2}:\d{2}/);
    expect(words.toUpperCase()).not.toContain("SÂN NHÀ");
    expect(scoreWords(true).toUpperCase()).toContain("SÂN NHÀ");
  });

  it("file JSON chạy tay nhận confirmedResults", () => {
    const raw = JSON.stringify({ ...scriptInput(), confirmedResults: [MATCH] });

    expect(parseRenderInput(raw).confirmedResults).toEqual([MATCH]);
  });

  it("thumbnail không đặt hai đội không gặp nhau cạnh nhau", () => {
    const title = "HAGL thoát nhóm cuối, Ninh Bình chen chân vào tốp 3";
    const stories = [{ storyIds: ["t1"], headline: title, outlets: ["VnExpress"], transfer: "khong-phai" }];
    const words = wordsOf(thumbnailLayers(scriptInput({ title, stories })));

    expect(words).toContain("HAGL");
    expect(words).not.toContain("Ninh Bình");
  });
});
