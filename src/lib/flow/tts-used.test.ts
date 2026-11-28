import { describe, expect, it } from "vitest";
import { ttsUsed } from "./tts-used";

const d = (model?: string) => ({ series: { ttsVoice: "Algenib" }, video: { progress: { steps: { tts: model ? { model } : {} } } } }) as unknown as Parameters<typeof ttsUsed>[0];

describe("ttsUsed — ô Giọng đọc hiện bộ máy + giọng đã đọc thật", () => {
  it("pipeline đã ghi → hiện đúng (VieNeu · Thục Đoan)", () => {
    expect(ttsUsed(d("VieNeu · Thục Đoan"))).toEqual({ engine: "VieNeu", voice: "Thục Đoan" });
  });
  it("chỉ có tên model → hiện nguyên văn", () => {
    expect(ttsUsed(d("gemini-3.8-flash-tts"))).toEqual({ engine: "gemini-3.8-flash-tts", voice: "Algenib" });
  });
  it("chưa ghi (video cũ) → Gemini + giọng của bộ như trước", () => {
    expect(ttsUsed(d())).toEqual({ engine: "Gemini TTS", voice: "Algenib" });
  });
});
