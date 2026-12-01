import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  blackoutProblem,
  durationDriftProblem,
  imageLicenseProblems,
  parseFreeze,
  parseSilence,
  parseTruePeak,
  subtitleDriftProblem,
} from "./qc-machine";
import type { ArtImage } from "./scene-art";
import type { Cue } from "./text";

const fixture = (name: string) => readFileSync(path.join(__dirname, "fixtures/qc", name), "utf8");
const cue = (start: number): Cue => ({ start, end: start + 2, text: "cue" });
const image = (overrides: Partial<ArtImage> = {}): ArtImage => ({
  file: "a.jpg", title: "Ảnh tư liệu", url: "https://commons/a.jpg", license: "CC BY-SA", artist: "ai", synthetic: false, ...overrides,
});

describe("parseFreeze — đứng hình", () => {
  it("2 đoạn đóng đủ start/duration → 2 vấn đề có mốc giây", () => {
    const freezes = parseFreeze(fixture("freeze.txt"));
    expect(freezes).toEqual([{ at: 10.0, duration: 3.5 }, { at: 42.2, duration: 2.1 }]);
  });
});

describe("parseSilence — mất tiếng", () => {
  it("4.2 giây (> ngưỡng mặc định 3) → 1 vấn đề; 2 giây → không", () => {
    const silences = parseSilence(fixture("silence.txt"));
    expect(silences).toEqual([{ at: 30.0, duration: 4.2 }]);
  });

  it("ngưỡng tuỳ chỉnh thấp hơn thì đoạn 2 giây cũng tính", () => {
    const silences = parseSilence(fixture("silence.txt"), 1.5);
    expect(silences).toHaveLength(2);
  });
});

describe("parseTruePeak — rè", () => {
  it("đọc đỉnh âm thực từ bản tóm tắt ebur128 peak=true", () => {
    expect(parseTruePeak(fixture("truepeak.txt"))).toBeCloseTo(-0.3);
  });

  it("không có mục True peak → null", () => {
    expect(parseTruePeak("    I:         -14.5 LUFS")).toBeNull();
  });
});

describe("subtitleDriftProblem — lệch phụ đề", () => {
  it("lệch trung bình > 0.5 giây → báo subtitle_drift", () => {
    const problem = subtitleDriftProblem([cue(1), cue(10)], [cue(1.8), cue(10.7)]);
    expect(problem?.kind).toBe("subtitle_drift");
  });

  it("lệch trung bình nhỏ → không báo", () => {
    expect(subtitleDriftProblem([cue(1), cue(10)], [cue(1.1), cue(10.2)])).toBeNull();
  });

  it("thiếu 1 trong 2 bộ mốc → không báo (chưa canh được)", () => {
    expect(subtitleDriftProblem([cue(1)], undefined)).toBeNull();
  });
});

describe("durationDriftProblem / blackoutProblem / imageLicenseProblems — dùng chung với historyQc", () => {
  it("lệch quá 2 giây → báo duration", () => {
    expect(durationDriftProblem(104, 100)?.kind).toBe("duration");
    expect(durationDriftProblem(101, 100)).toBeNull();
  });

  it("log có black_start → báo black kèm mốc giây", () => {
    const problem = blackoutProblem("[blackdetect] black_start:12.5 black_end:14");
    expect(problem?.kind).toBe("black");
    expect(problem?.at).toBe(12.5);
  });

  it("ảnh tư liệu thiếu giấy phép → báo license, ảnh AI (synthetic) bỏ qua", () => {
    const problems = imageLicenseProblems([image({ license: "" }), image({ synthetic: true, license: "", url: "" })]);
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe("license");
  });
});
