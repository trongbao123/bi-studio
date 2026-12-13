import { describe, expect, it } from "vitest";
import { ttsPlanned, ttsUsed } from "./tts-used";

const d = (model?: string, series = {}) => ({ series: { ttsVoice: "Algenib", narratorKind: null, narrators: {}, ...series }, video: { progress: { steps: { tts: model ? { model } : {} } } } }) as unknown as Parameters<typeof ttsUsed>[0];

describe("ttsUsed — ô Giọng đọc hiện bộ máy + giọng đã đọc thật", () => {
  it("pipeline đã ghi → hiện đúng (VieNeu · Thục Đoan)", () => {
    expect(ttsUsed(d("VieNeu · Thục Đoan"))).toEqual({ engine: "VieNeu", voice: "Thục Đoan", rendered: true });
  });
  it("chỉ có tên model → hiện nguyên văn", () => {
    expect(ttsUsed(d("gemini-3.8-flash-tts"))).toEqual({ engine: "gemini-3.8-flash-tts", voice: "Algenib", rendered: true });
  });
  it("chưa ghi (video cũ) → VieNeu người kể mặc định (không còn giọng cloud)", () => {
    expect(ttsUsed(d())).toEqual({ engine: "VieNeu", voice: "Đức Trí", rendered: false });
  });
  it("chưa render + chuyện đời: hiện người kể VieNeu đã chọn thay vì giọng Gemini cũ", () => {
    const series = { narratorKind: "life", narrators: { female: "Mỹ Duyên" } };
    expect(ttsUsed(d(undefined, series))).toEqual({ engine: "VieNeu", voice: "Đức Trí (nam) · Mỹ Duyên (nữ)", rendered: false });
  });
});

describe("ttsPlanned — giọng cho lần render sau", () => {
  it("lịch sử: người dẫn đã chọn, thiếu thì Thanh Bình", () => {
    expect(ttsPlanned(d(undefined, { narratorKind: "history" }))).toEqual({ engine: "VieNeu", voice: "Thanh Bình" });
    expect(ttsPlanned(d(undefined, { narratorKind: "history", narrators: { history: "Đức Trí" } })).voice).toBe("Đức Trí");
  });
  it("thể loại khác: VieNeu người kể nam mặc định; giọng nữ cũ => người kể nữ", () => {
    expect(ttsPlanned(d())).toEqual({ engine: "VieNeu", voice: "Đức Trí" });
    expect(ttsPlanned(d(undefined, { ttsVoice: "Gacrux" }))).toEqual({ engine: "VieNeu", voice: "Thục Đoan" });
  });
});
