import { describe, expect, it } from "vitest";

// Nạp render.ts (nặng) có lúc quá 5 giây khi chạy cả bộ song song (cùng cách tts-engines.test.ts đang làm).
describe("narrateScript — không nhấn nhá theo cảm xúc (LIFE-VOICE-CLEAN AC-1/AC-2, chủ kênh 6/12/2026)", { timeout: 30_000 }, () => {
  it("turnPauseFilter: chỉ apad theo khoảng lặng TURN_GAP, không atempo/asetrate theo cảm xúc", async () => {
    const { turnPauseFilter } = await import("./render");
    expect(turnPauseFilter(0.3)).toBe("apad=pad_dur=0.3");
    expect(turnPauseFilter(1.2)).toBe("apad=pad_dur=1.2");
    expect(turnPauseFilter(0.3)).not.toMatch(/atempo|asetrate/);
  });
});
