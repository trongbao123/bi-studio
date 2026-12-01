import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  blackoutProblem,
  durationDriftProblem,
  imageLicenseProblems,
  machineQc,
  parseFreeze,
  parseSilence,
  parseTruePeak,
  subtitleDriftProblem,
  technicalScoreOf,
  type MachineQcProblem,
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

  it("đoạn còn mở khi hết log (video kết thúc giữa lúc đứng hình) → báo, đóng lại bằng độ dài đo được", () => {
    const freezes = parseFreeze("freeze_start: 290.0", 300);
    expect(freezes).toEqual([{ at: 290.0, duration: 10 }]);
  });

  it("không cho độ dài đo được (totalSeconds) → đoạn còn mở bị bỏ, không suy đoán", () => {
    expect(parseFreeze("freeze_start: 290.0")).toEqual([]);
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

  it("đoạn còn mở khi hết log → báo, đóng lại bằng độ dài đo được", () => {
    const silences = parseSilence("silence_start: 295.0", 3, 300);
    expect(silences).toEqual([{ at: 295.0, duration: 5 }]);
  });
});

describe("parseTruePeak — rè", () => {
  it("đọc đỉnh âm thực từ bản tóm tắt ebur128 peak=true", () => {
    expect(parseTruePeak(fixture("truepeak.txt"))).toBeCloseTo(-0.3);
  });

  it("không có mục True peak → null", () => {
    expect(parseTruePeak("    I:         -14.5 LUFS")).toBeNull();
  });

  it("bản ffmpeg ghi nhãn dBFS thay vì dBTP (gặp trên máy thật) → vẫn đọc được", () => {
    expect(parseTruePeak("  True peak:\n    Peak:        0.2 dBFS")).toBeCloseTo(0.2);
  });
});

describe("subtitleDriftProblem — lệch phụ đề, khớp theo mốc gần nhất (không theo chỉ số)", () => {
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

  it("2 bên tách câu khác số dòng nhưng mốc gần nhau → không báo lệch oan (khớp theo thời gian, không theo chỉ số)", () => {
    // Gốc 3 dòng ngắn; bản canh ghép lại 2 dòng — số dòng khác nhau nhưng mốc đầu mỗi dòng vẫn gần nhau.
    const cues = [cue(1.0), cue(4.0), cue(7.0)];
    const alignedCues = [cue(1.1), cue(4.1), cue(7.2)];
    expect(subtitleDriftProblem(cues, alignedCues)).toBeNull();
  });

  it("khớp được dưới nửa số dòng (lệch quá xa, ngoài cửa sổ 3s) → bỏ qua, không báo", () => {
    // Chỉ 1/3 dòng có mốc canh trong cửa sổ 3s — dưới ngưỡng khớp 50%, dữ liệu chưa đủ tin.
    const cues = [cue(1.0), cue(20.0), cue(40.0)];
    const alignedCues = [cue(1.2)];
    expect(subtitleDriftProblem(cues, alignedCues)).toBeNull();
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

describe("technicalScoreOf — 100 − 25/lỗi nặng − 5/lỗi nhẹ, sàn 0", () => {
  const problem = (kind: MachineQcProblem["kind"]): MachineQcProblem => ({ kind, note: "x" });

  it("không lỗi → 100", () => {
    expect(technicalScoreOf([])).toBe(100);
  });

  it("1 lỗi nặng (black) + 1 lỗi nhẹ (loudness) → 100 − 25 − 5 = 70", () => {
    expect(technicalScoreOf([problem("black"), problem("loudness")])).toBe(70);
  });

  it("nhiều lỗi nặng kẹp sàn 0, không âm", () => {
    expect(technicalScoreOf([problem("black"), problem("freeze"), problem("silence"), problem("clipping"), problem("license")])).toBe(0);
  });

  it("note bắt đầu bằng 'Không đo được' luôn tính nhẹ dù kind là clipping (lỗi nặng theo kind)", () => {
    const unmeasured: MachineQcProblem = { kind: "clipping", note: "Không đo được đỉnh âm thực (ebur128 không trả true peak)" };
    expect(technicalScoreOf([unmeasured])).toBe(95);
  });
});

describe("machineQc — gộp từ log ffmpeg (tiêm runFfmpegLog/measureDuration, không gọi ffmpeg thật)", () => {
  const videoLogOk = "";
  const audioLogOk = "    I:         -14.5 LUFS\n  True peak:\n    Peak:        -3.0 dBTP";

  it("không lỗi gì (log sạch, đo được LUFS/true peak, đúng thời lượng) → pass, điểm 100", async () => {
    const result = await machineQc(
      { file: "f.mp4", expectedSeconds: 300 },
      { measureDuration: async () => 300, runFfmpegLog: async (args) => (args.includes("-an") ? videoLogOk : audioLogOk) },
    );
    expect(result).toEqual({ pass: true, technicalScore: 100, problems: [] });
  });

  it("video log có đứng hình dùng ngưỡng d=8 (QC.maxFreezeSeconds) trong câu lệnh freezedetect", async () => {
    const calls: string[][] = [];
    await machineQc(
      { file: "f.mp4", expectedSeconds: 300 },
      {
        measureDuration: async () => 300,
        runFfmpegLog: async (args) => {
          calls.push(args);
          return args.includes("-an") ? videoLogOk : audioLogOk;
        },
      },
    );
    const videoArgs = calls.find((args) => args.includes("-an")) ?? [];
    expect(videoArgs.join(" ")).toMatch(/freezedetect=n=-60dB:d=8/);
  });

  it("đứng hình + mất tiếng + rè + thiếu giấy phép ảnh → đủ lỗi, điểm trừ đúng công thức", async () => {
    const videoLog = "[freezedetect] freeze_start: 20.0\n[freezedetect] freeze_duration: 9.0";
    const audioLog = [
      "[silencedetect] silence_start: 50.0",
      "[silencedetect] silence_end: 54.5 | silence_duration: 4.5",
      "  True peak:",
      "    Peak:        -0.3 dBTP",
      "    I:         -14.5 LUFS",
    ].join("\n");
    const result = await machineQc(
      { file: "f.mp4", expectedSeconds: 300, images: [image({ license: "" })] },
      { measureDuration: async () => 300, runFfmpegLog: async (args) => (args.includes("-an") ? videoLog : audioLog) },
    );
    const kinds = result.problems.map((p) => p.kind).sort();
    expect(kinds).toEqual(["clipping", "freeze", "license", "silence"]);
    // 4 lỗi nặng: 100 − 25*4 = 0 (kẹp sàn).
    expect(result.technicalScore).toBe(0);
    expect(result.pass).toBe(false);
  });

  it("đứng hình/mất tiếng còn mở tới hết video → vẫn báo (không bị bỏ), đóng bằng thời lượng đo được", async () => {
    const videoLog = "[freezedetect] freeze_start: 290.0";
    const audioLog = "[silencedetect] silence_start: 295.0\n  True peak:\n    Peak:        -3.0 dBTP\n    I:         -14.5 LUFS";
    const result = await machineQc(
      { file: "f.mp4", expectedSeconds: 300 },
      { measureDuration: async () => 300, runFfmpegLog: async (args) => (args.includes("-an") ? videoLog : audioLog) },
    );
    const freeze = result.problems.find((p) => p.kind === "freeze");
    const silence = result.problems.find((p) => p.kind === "silence");
    expect(freeze?.note).toMatch(/10\.0 giây/);
    expect(silence?.note).toMatch(/5\.0 giây/);
  });

  it("ebur128 không trả true peak/LUFS → báo 'Không đo được' (lỗi nhẹ), không coi là rè/âm lượng sai thật", async () => {
    const result = await machineQc(
      { file: "f.mp4", expectedSeconds: 300 },
      { measureDuration: async () => 300, runFfmpegLog: async () => "" },
    );
    const clipping = result.problems.find((p) => p.kind === "clipping");
    const loudness = result.problems.find((p) => p.kind === "loudness");
    expect(clipping?.note).toMatch(/Không đo được/);
    expect(loudness?.note).toMatch(/Không đo được/);
    // Cả 2 đều tính lỗi nhẹ (−5 mỗi lỗi): 100 − 5 − 5 = 90.
    expect(result.technicalScore).toBe(90);
  });
});
