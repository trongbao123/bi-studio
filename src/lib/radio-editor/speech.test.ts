import { expect, it, vi } from "vitest";
import { suggestRadioSpeech } from "./storage-ai";

const generateText = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prompts/store", () => ({ loadPromptPack: vi.fn(), promptText: () => "Biên tập lời." }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateText }) }));

it("requires a short AI suggestion and rejects over-budget output", async () => {
  generateText.mockResolvedValue("lời ".repeat(40));
  await expect(suggestRadioSpeech("Lời gốc", 2)).rejects.toThrow(/Lời quá dài cho khung 2 giây/);
  expect(generateText.mock.calls[0][0].system).toMatch(/\d+ chữ/);
});

it("preserves the full spoken line up to 1.25x and rejects longer measured audio", async () => {
  const { radioSpeechTempo } = await import("./speech");
  expect(radioSpeechTempo(2.5, 2)).toBe(1.25);
  expect(() => radioSpeechTempo(2.51, 2)).toThrow();
});
