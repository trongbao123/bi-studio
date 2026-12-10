import { describe, expect, it } from "vitest";
import { decide, scoreVideo } from "./qc-score";
import { DEFAULT_QC_SAMPLING, qcSamplingFromEnv, sampledQcWindows, windowsAsRanges } from "./qc-sampling";
import type { QcWindowVerdict } from "./qc-types";

const MIN = 60;
const verdict = (value: number): QcWindowVerdict => ({
  scores: { visualMatch: value, pacing: value, characterConsistency: value, voice: value, musicSfx: value, retentionRisk: value, subtitles: value, technical: null },
  issues: [],
});
const machine = { pass: true, technicalScore: 100 };

describe("sampledQcWindows", () => {
  it("video 60 phút: 10 phút đầu + 1 giữa + 1 cuối", () => {
    expect(sampledQcWindows(60 * MIN)).toEqual([{ from: 0, to: 600 }, { from: 1500, to: 2100 }, { from: 3000, to: 3600 }]);
  });
  it("video 90 phút: 3 cửa sổ, cuối chứa phút cuối", () => {
    const windows = sampledQcWindows(90 * MIN);
    expect(windows).toEqual([{ from: 0, to: 600 }, { from: 2400, to: 3000 }, { from: 4800, to: 5400 }]);
  });
  it("video dưới 10 phút giữ nguyên một cửa sổ", () => {
    expect(sampledQcWindows(300)).toEqual([{ from: 0, to: 300 }]);
    expect(sampledQcWindows(600)).toEqual([{ from: 0, to: 600 }]);
  });
  it("video vừa quá 10 phút chấm hết như cũ", () => {
    expect(sampledQcWindows(1500)).toEqual([{ from: 0, to: 600 }, { from: 600, to: 1200 }, { from: 1200, to: 1500 }]);
  });
  it("xác định: cùng độ dài ra cùng cửa sổ, không chồng nhau, tối đa 5 với 4 mẫu", () => {
    const policy = { ...DEFAULT_QC_SAMPLING, sampleWindows: 4 };
    const windows = sampledQcWindows(90 * MIN, policy);
    expect(windows).toEqual(sampledQcWindows(90 * MIN, policy));
    expect(windows).toHaveLength(5);
    windows.slice(1).forEach((window, index) => expect(window.from).toBeGreaterThanOrEqual(windows[index].to));
    expect(windows.at(-1)?.to).toBe(90 * MIN);
  });
  it("đọc env, giá trị sai rơi về mặc định", () => {
    expect(qcSamplingFromEnv({ QC_FULL_SECONDS: "1200", QC_SAMPLE_WINDOWS: "3" })).toMatchObject({ fullSeconds: 1200, sampleWindows: 3 });
    expect(qcSamplingFromEnv({ QC_FULL_SECONDS: "abc", QC_SAMPLE_WINDOWS: "-1" })).toEqual(DEFAULT_QC_SAMPLING);
  });
  it("ghi phạm vi dạng [từ, đến]", () => {
    expect(windowsAsRanges(sampledQcWindows(60 * MIN))).toEqual([[0, 600], [1500, 2100], [3000, 3600]]);
  });
});

describe("coverage và quyết định trên tập mẫu", () => {
  const input = (windows: (QcWindowVerdict | "skipped")[]) => {
    const result = scoreVideo(windows, machine);
    return { result, decision: decide({ score: result.score, aiCoverage: result.aiCoverage, machinePass: true, round: 0, policy: "auto" }) };
  };
  it("3 cửa sổ mẫu chấm xong đạt → publish dù video dài 60 phút", () => {
    const { result, decision } = input([verdict(95), verdict(95), verdict(95)]);
    expect(result.aiCoverage).toBe(1);
    expect(decision).toBe("publish");
  });
  it("một cửa sổ mẫu chưa chấm → held", () => {
    const { result, decision } = input([verdict(95), "skipped", verdict(95)]);
    expect(result.aiCoverage).toBeCloseTo(2 / 3);
    expect(decision).toBe("held");
  });
  it("cửa sổ mẫu chấm thấp → không publish", () => {
    expect(input([verdict(95), verdict(40), verdict(95)]).decision).not.toBe("publish");
  });
});
