import { afterEach, expect, it, vi } from "vitest";
import { lifeThumbnailOverlaySvg } from "./life-thumb-lettering";
import { lifeThumbnailPhotoBrief } from "./life-thumb-photo";
import { IVOI_VOICES } from "./tts-ivoi";
import { narratorEngines } from "./render";
import { DEFAULT_NARRATORS } from "@/lib/tts/vieneu-voices";
import { LIFE_NARRATION_TEMPO } from "@/lib/story/constants/visual-format.constant";
import { LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE } from "@/lib/story/life";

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

it.each([LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE, ""])("VOICE-NORTH AC-1 [YC-4][YC-5] truyện đời luôn đọc bằng ô male của bộ (Đức Trí), kể cả khi giọng cũ là %j", voice => {
  vi.stubEnv("TTS_ENGINE", "vieneu");
  const engines = narratorEngines({ life: true, history: false, voice });

  expect(engines[0]).toMatchObject({ name: "VieNeu", narrator: DEFAULT_NARRATORS.male });
});

it("VOICE-NORTH AC-4 [YC-1][YC-2][YC-3] reads the life narration at original speed (no atempo)", () => {
  expect(LIFE_NARRATION_TEMPO).toBe(1);
});

it("AC-4 uses the elderly voice of the explicitly selected ivoi engine", () => {
  vi.stubEnv("TTS_ENGINE", "ivoi");
  vi.stubEnv("IVOI_API_KEY", "fixture");
  const engines = narratorEngines({ life: true, history: false, voice: LIFE_TTS_VOICE_FEMALE });

  expect(engines.map(engine => [engine.name, engine.narrator])).toEqual([["ivoi", IVOI_VOICES.male.old[0]]]);
});

it("VOICE-NORTH AC-1 [YC-4] respects the series male narrator slot, never the female slot", () => {
  vi.stubEnv("TTS_ENGINE", "vieneu");
  const engines = narratorEngines({ life: true, history: false, voice: LIFE_TTS_VOICE_FEMALE, narrators: { male: "Thiện Minh", female: "Thục Đoan" } });
  expect(engines[0]).toMatchObject({ name: "VieNeu", narrator: "Thiện Minh" });
});
