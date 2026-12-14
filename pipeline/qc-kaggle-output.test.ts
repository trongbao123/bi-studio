import { describe, expect, it, vi } from "vitest";
import { buildJobsJson, cuesInWindow, QC_ASR_MODEL, QC_VLM_MODEL, verdictFromKernel, verdictsFromResults } from "./qc-kaggle-output";

const SCORES = { visualMatch: 80, pacing: 70, characterConsistency: null, voice: 90, musicSfx: null, retentionRisk: 75, subtitles: 85, technical: 100 };
const window = { from: 600, to: 1200 };

describe("cuesInWindow", () => {
  it("chỉ giữ cue chạm cửa sổ, đổi sang giây trong cửa sổ, cắt hai đầu", () => {
    const cues = [{ start: 590, end: 605, text: "a" }, { start: 700, end: 710, text: "b" }, { start: 1195, end: 1300, text: "c" }, { start: 1300, end: 1310, text: "d" }];
    expect(cuesInWindow(cues, window)).toEqual([{ start: 0, end: 5, text: "a" }, { start: 100, end: 110, text: "b" }, { start: 595, end: 600, text: "c" }]);
  });
});

describe("buildJobsJson", () => {
  it("ghi model, nhịp khung hình và từng cửa sổ", () => {
    const jobs = JSON.parse(buildJobsJson([{ ...window, id: "w0", file: "w0.mp4", context: "ctx", cues: [] }]));
    expect(jobs).toMatchObject({ vlm: QC_VLM_MODEL, asr: QC_ASR_MODEL, frameStep: 3, windows: [{ id: "w0", from: 600, to: 1200, file: "w0.mp4" }] });
  });

  it("AC-5 gửi template chưa render của qc.chunk, còn nguyên {{biến}} để kernel tự render", () => {
    const jobs = JSON.parse(buildJobsJson([{ ...window, id: "w0", file: "w0.mp4", context: "ctx", cues: [] }]));
    expect(jobs.prompts).toEqual({ "qc.chunk": "[qc.chunk] {{count}} {{step}} {{t0}} {{t1}} {{narration}} {{context}}" });
  });
});

describe("verdictFromKernel", () => {
  it("giữ null (không bịa), cộng window.from vào mốc lỗi, ép trong cửa sổ", () => {
    const verdict = verdictFromKernel({ scores: SCORES, issues: [{ at: 10, until: 20, criterion: "visualMatch", severity: "major", note: " lạc cảnh ", suggestion: "vẽ lại" }, { at: 590, until: 700, criterion: "subtitles", severity: "minor", note: "n", suggestion: "s" }] }, window);
    expect(verdict.scores.musicSfx).toBeNull();
    expect(verdict.scores.voice).toBe(90);
    expect(verdict.issues[0]).toMatchObject({ at: 610, until: 620, note: "lạc cảnh" });
    expect(verdict.issues[1]).toMatchObject({ at: 1190, until: 1200 });
  });

  it("bỏ issue sai tiêu chí / thiếu ghi chú / khoảng rỗng; điểm ngoài 0–100 bị kẹp", () => {
    const verdict = verdictFromKernel({ scores: { ...SCORES, voice: 140 }, issues: [
      { at: 1, until: 2, criterion: "lạ", severity: "major", note: "x", suggestion: "y" },
      { at: 1, until: 2, criterion: "pacing", severity: "major", note: "", suggestion: "y" },
      { at: 5, until: 5, criterion: "pacing", severity: "major", note: "x", suggestion: "y" },
    ] }, window);
    expect(verdict.issues).toEqual([]);
    expect(verdict.scores.voice).toBe(100);
  });

  it.each([null, "x", { scores: SCORES }, { scores: { ...SCORES, voice: "cao" }, issues: [] }])("hình dạng sai %j → ném lỗi", (raw) => {
    expect(() => verdictFromKernel(raw, window)).toThrow();
  });
});

describe("verdictsFromResults", () => {
  it("cửa sổ hỏng/không biết id bị bỏ, cửa sổ tốt còn lại", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const windows = new Map([["w0", window], ["w1", window]]);
    const out = verdictsFromResults({ windows: [{ id: "w0", scores: SCORES, issues: [] }, { id: "w1", scores: null, issues: [] }, { id: "zz", scores: SCORES, issues: [] }] }, windows);
    expect([...out.keys()]).toEqual(["w0"]);
    warn.mockRestore();
  });

  it("thiếu windows → ném", () => {
    expect(() => verdictsFromResults({}, new Map())).toThrow(/windows/);
  });
});
