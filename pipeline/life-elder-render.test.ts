import { afterEach, expect, it, vi } from "vitest";
import { lifeThumbnailOverlaySvg } from "./life-thumb-lettering";
import { lifeThumbnailPhotoBrief } from "./life-thumb-photo";
import { narratorEngines } from "./render";

afterEach(() => vi.unstubAllEnvs());

it.each(["a", "b", "c"] as const)("AC-4 keeps the elderly narrator in focus for thumbnail %s", id => {
  const narrator = { age: 73, gender: "female" } as const;
  const image = lifeThumbnailPhotoBrief({
    id, narrator, title: "Chuyến xe cuối ngày", cast: "adult son", scene: "holding a suitcase", rules: "",
  });

  expect(JSON.parse(image)).toMatchObject({ subject: { role: "narrator", age: 73, gender: "female" } });
});

it("AC-4 draws the actual channel name as escaped text alongside the publication caption", () => {
  const svg = lifeThumbnailOverlaySvg(["MỘT CHUYẾN XE"], "Kênh <Mẹ> & Con");
  expect(svg).toContain("Kênh &lt;Mẹ&gt; &amp; Con");
  expect(svg).toContain("MỘT CHUYẾN XE");
});

it.each([
  ["male", "Thiền Tâm Đức"],
  ["female", "Kim Thanh"],
] as const)("AC-4 selects an elderly VieNeu voice matching the recorded %s narrator", (gender, expected) => {
  vi.stubEnv("TTS_ENGINE", "vieneu");
  const elderNarrator = { age: 68, gender };
  const engines = narratorEngines({ life: true, history: false, voice: "", elderNarrator });

  expect(engines[0]).toMatchObject({ name: "VieNeu", narrator: expected });
});

it("AC-4 keeps the catalogued elderly voice under a channel-wide alternate engine setting", () => {
  vi.stubEnv("TTS_ENGINE", "ivoi");
  vi.stubEnv("IVOI_API_KEY", "fixture");
  const elderNarrator = { age: 71, gender: "male" } as const;
  const engines = narratorEngines({ life: true, history: false, voice: "", elderNarrator });

  expect(engines.map(engine => engine.narrator)).toEqual(["Thiền Tâm Đức"]);
});
