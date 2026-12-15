import { afterEach, expect, it, vi } from "vitest";
import { lifeThumbnailOverlaySvg } from "./life-thumb-lettering";
import { lifeThumbnailPhotoBrief } from "./life-thumb-photo";
import { IVOI_VOICES } from "./tts-ivoi";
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

it("AC-4 uses the elderly voice of the explicitly selected ivoi engine", () => {
  vi.stubEnv("TTS_ENGINE", "ivoi");
  vi.stubEnv("IVOI_API_KEY", "fixture");
  const elderNarrator = { age: 71, gender: "male" } as const;
  const engines = narratorEngines({ life: true, history: false, voice: "", elderNarrator });

  expect(engines.map(engine => [engine.name, engine.narrator])).toEqual([["ivoi", IVOI_VOICES.male.old[0]]]);
});

it("AC-4 respects the series VieNeu narrator selected for the elder's gender", () => {
  vi.stubEnv("TTS_ENGINE", "vieneu");
  const engines = narratorEngines({ life: true, history: false, voice: "", elderNarrator: { age: 70, gender: "male" }, narrators: { male: "Thái Sơn" } });
  expect(engines[0]).toMatchObject({ name: "VieNeu", narrator: "Thái Sơn" });
});
