import { describe, expect, it } from "vitest";
import { legacyCues, measureBodyOffset } from "./life-short-cues";

describe("measureBodyOffset", () => {
  it("lấy độ dài long trừ narration khi trong khoảng 0–120s", () => {
    expect(measureBodyOffset({ longSeconds: 3660, narrationSeconds: 3600, lastSceneEnd: 3599 })).toEqual({ ok: true, seconds: 60 });
  });
  it("độ lệch âm do làm tròn mili giây coi là 0", () => {
    expect(measureBodyOffset({ longSeconds: 4654.373, narrationSeconds: 4654.374, lastSceneEnd: 4654.37 })).toEqual({ ok: true, seconds: 0 });
  });
  it("bỏ video khi độ lệch ngoài khoảng", () => {
    expect(measureBodyOffset({ longSeconds: 3800, narrationSeconds: 3600, lastSceneEnd: 3600 }).ok).toBe(false);
    expect(measureBodyOffset({ longSeconds: 3500, narrationSeconds: 3600, lastSceneEnd: 3600 }).ok).toBe(false);
  });
  it("bỏ video khi narration không cùng bản với các cảnh", () => {
    expect(measureBodyOffset({ longSeconds: 3660, narrationSeconds: 3600, lastSceneEnd: 3500 }).ok).toBe(false);
  });
  it("bỏ video khi thiếu số đo", () => {
    expect(measureBodyOffset({ longSeconds: Number.NaN, narrationSeconds: 3600, lastSceneEnd: 3600 }).ok).toBe(false);
  });
});

describe("legacyCues", () => {
  const scenes = [
    { end: 10, text: "Câu một. Câu hai." },
    { end: 20, text: "Câu ba. Câu bốn." },
  ];

  it("cộng độ lệch, giữ thứ tự và phủ kín từng cảnh", () => {
    const cues = legacyCues({ scenes, pauses: [], offset: 60 });
    expect(cues.map((cue) => cue.text)).toEqual(["Câu một.", "Câu hai.", "Câu ba.", "Câu bốn."]);
    expect(cues[0].start).toBe(60);
    expect(cues[1].end).toBeCloseTo(70);
    expect(cues[3].end).toBeCloseTo(80);
    expect(cues.every((cue, i) => cue.end > cue.start && (i === 0 || cue.start >= cues[i - 1].start))).toBe(true);
  });

  it("kéo mốc hết câu về khoảng lặng thật trong cảnh", () => {
    const cues = legacyCues({ scenes, pauses: [4.4, 15], offset: 0 });
    expect(cues[0].end).toBeCloseTo(4.4);
    expect(cues[2].end).toBeCloseTo(15);
  });

  it("bỏ câu lặp ở ranh giới hai cảnh", () => {
    const cues = legacyCues({ scenes: [{ end: 10, text: "A. B." }, { end: 20, text: "B. C." }], pauses: [], offset: 0 });
    expect(cues.map((cue) => cue.text)).toEqual(["A.", "B.", "C."]);
  });
});
