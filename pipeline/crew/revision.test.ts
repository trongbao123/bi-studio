import { describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import { defaultEdl, shotIdOf, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { DEFAULT_QC_THRESHOLDS } from "@/lib/crew/qc-score";
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import type { CrewJobCtx, CrewRecorder } from "../crew";
import type { MachineQc } from "../qc-machine";
import { issuesToShots, runQcAndRevise, type RunQcAndReviseDeps, type RunQcAndReviseInput } from "./revision";

/** Verdict với mọi tiêu chí cùng một điểm (khuôn giống `src/lib/crew/qc-score.test.ts`). */
function verdict(score: number, issues: QcIssue[] = []): QcWindowVerdict {
  const scores = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) scores[criterion] = score;
  return { scores, issues };
}

function machine(technicalScore: number, pass = true): MachineQc {
  return { pass, technicalScore, problems: pass ? [] : [{ kind: "duration", note: "lệch thời lượng" }] };
}

function issue(at: number, until: number, overrides: Partial<QcIssue> = {}): QcIssue {
  return { at, until, criterion: "visualMatch", severity: "major", note: "hình sai bối cảnh", suggestion: "vẽ lại", ...overrides };
}

const PROVIDER = {} as TextProvider;

/** Tay cầm `CrewRecorder` giả — ghi lại role/attempt đã `start`, không cần DB (khuôn giống `pipeline/render-film-editor.test.ts`). */
function fakeRecorder() {
  const started: { role: string; attempt?: number }[] = [];
  const recorder = {
    start: vi.fn(async (role: string, _ctx: CrewJobCtx, attempt?: number) => {
      started.push({ role, attempt });
      return { done: vi.fn(async () => {}), returned: vi.fn(async () => {}), fail: vi.fn(async () => {}), skip: vi.fn(async () => {}) };
    }),
  } as unknown as CrewRecorder;
  return { recorder, started };
}

const SHOT_A: DirectorShot = { id: shotIdOf(0), start: 50, end: 60 };

function baseInput(overrides: Partial<RunQcAndReviseInput> = {}): RunQcAndReviseInput {
  const shots = [SHOT_A];
  return {
    videoId: 1,
    channel: "lich-su",
    file: "v0.mp4",
    shots,
    edl: defaultEdl(shots, "lich-su"),
    cues: [],
    seconds: 100,
    lessons: "",
    provider: PROVIDER,
    context: "kênh lịch sử, trầm, giấy cũ sepia",
    rerender: vi.fn(async () => "v1.mp4"),
    ...overrides,
  };
}

describe("issuesToShots", () => {
  const shots = [{ id: "s8", start: 8, end: 12 }, { id: "s12", start: 12, end: 16 }, { id: "s20", start: 20, end: 24 }];

  it("issue 10–14s phủ shot 8–12 và 12–16 → gắn vào CẢ HAI shot", () => {
    const overlapping = issue(10, 14);
    const byShot = issuesToShots([overlapping], shots, true);
    expect([...byShot.keys()].sort()).toEqual(["s12", "s8"]);
    expect(byShot.get("s8")).toEqual([overlapping]);
    expect(byShot.get("s12")).toEqual([overlapping]);
    expect(byShot.has("s20")).toBe(false);
  });

  it("minorToo=false → bỏ lỗi minor, chỉ giữ major", () => {
    const major = issue(10, 11, { severity: "major" });
    const minor = issue(10, 11, { severity: "minor" });
    expect([...issuesToShots([major, minor], shots, false).get("s8")!]).toEqual([major]);
    expect([...issuesToShots([major, minor], shots, true).get("s8")!]).toEqual([major, minor]);
  });

  it("issue.shotIds có sẵn → dùng trực tiếp, không suy theo at/until", () => {
    const located = issue(0, 1, { shotIds: ["s20"] });
    const byShot = issuesToShots([located], shots, true);
    expect([...byShot.keys()]).toEqual(["s20"]);
  });
});

describe("runQcAndRevise", () => {
  it("vòng 0 điểm 70 (revise) → patch + rerender đúng shot → vòng 1 điểm 92 → publish, rounds 1", async () => {
    const patchedEdl: Edl = { ...defaultEdl([SHOT_A], "lich-su"), notes: "vá" };
    const brokenIssue = issue(52, 58);
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 92 : 70)),
      reviewWindow: vi.fn(async (_w, file) => (file === "v1.mp4" ? verdict(92) : verdict(70, [brokenIssue]))),
      patchEdl: vi.fn(async (o) => {
        expect(o.issues).toEqual([brokenIssue]);
        expect(o.shots).toEqual([SHOT_A]);
        return { edl: patchedEdl, failed: false };
      }),
    };
    const rerender = vi.fn(async (shotIds: string[], edl: Edl) => {
      expect(shotIds).toEqual([SHOT_A.id]);
      expect(edl).toBe(patchedEdl);
      return "v1.mp4";
    });
    const { recorder, started } = fakeRecorder();

    const result = await runQcAndRevise(baseInput({ deps, rerender, recorder }));

    expect(result).toEqual({ file: "v1.mp4", decision: "publish", score: 92, byCriterion: expect.any(Object), aiCoverage: 1, rounds: 1, issues: [] });
    expect(rerender).toHaveBeenCalledTimes(1);
    expect(started.filter((s) => s.role === "qc").map((s) => s.attempt)).toEqual([1, 2]);
    expect(started.filter((s) => s.role === "film-editor").map((s) => s.attempt)).toEqual([1]);
  });

  it("vòng 1 điểm 65 (< 70 vòng 0) → bản trả về là file vòng 0; sau vòng 2 vẫn <80 → held, rounds 2", async () => {
    const brokenIssue = issue(52, 58);
    const scoreByFile: Record<string, number> = { "v0.mp4": 70, "v1.mp4": 65, "v2.mp4": 68 };
    const nextFile: Record<string, string> = { "v0.mp4": "v1.mp4", "v1.mp4": "v2.mp4" };
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async ({ file }) => machine(scoreByFile[file])),
      reviewWindow: vi.fn(async (_w, file) => verdict(scoreByFile[file], [brokenIssue])),
      patchEdl: vi.fn(async (o) => ({ edl: { ...o.edl, notes: `vá-${o.shots.length}` }, failed: false })),
    };
    let file = "v0.mp4";
    const rerender = vi.fn(async () => {
      file = nextFile[file];
      return file;
    });

    const result = await runQcAndRevise(baseInput({ deps, rerender }));

    expect(result.file).toBe("v0.mp4");
    expect(result.score).toBe(70);
    expect(result.decision).toBe("held");
    expect(result.rounds).toBe(2);
    expect(rerender).toHaveBeenCalledTimes(2);
  });

  it("QC AI vòng sau chỉ gọi lại cửa sổ ±15s quanh shot vừa vá — cửa sổ khác giữ verdict cũ (đếm lời gọi)", async () => {
    const shotA: DirectorShot = { id: "sA", start: 50, end: 60 };
    const shotB: DirectorShot = { id: "sB", start: 650, end: 660 };
    const brokenIssue = issue(52, 58, { shotIds: ["sA"] });
    const scoreOf = (window: { from: number }, file: string) => (window.from === 0 ? (file === "v1.mp4" ? 92 : 70) : 70);
    const reviewWindow = vi.fn(async (window: { from: number; to: number }, file: string) => verdict(scoreOf(window, file), window.from === 0 && file === "v0.mp4" ? [brokenIssue] : []));
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 92 : 70)),
      reviewWindow,
      patchEdl: vi.fn(async (o) => ({ edl: { ...o.edl, notes: "vá" }, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");

    const result = await runQcAndRevise(baseInput({ shots: [shotA, shotB], edl: defaultEdl([shotA, shotB], "lich-su"), seconds: 700, deps, rerender }));

    // Vòng 0: 2 cửa sổ ([0,600] và [600,700]) đều được QC AI xem. Vòng 1: chỉ cửa sổ [0,600] (chứa shot vừa
    // vá, biên [35,75]) được xem lại; cửa sổ [600,700] giữ verdict vòng 0 (không gọi lại) → tổng 3 lần gọi.
    expect(reviewWindow).toHaveBeenCalledTimes(3);
    expect(reviewWindow.mock.calls.map(([w, file]) => `${w.from}@${file}`)).toEqual(["0@v0.mp4", "600@v0.mp4", "0@v1.mp4"]);
    // Trộn điểm cửa sổ mới (92) với cửa sổ cũ giữ lại (70) → không đạt 90 để tự đăng thẳng (hybrid → chờ duyệt).
    expect(result.decision).toBe("approval");
  });

  it("lỗi visualMatch trên shot → gọi redraw đúng shot kèm ghi chú lỗi, trước khi patchEdl/rerender", async () => {
    const brokenIssue = issue(52, 58, { note: "tranh sai trang phục" });
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 95 : 70)),
      reviewWindow: vi.fn(async (_w, file) => (file === "v1.mp4" ? verdict(95) : verdict(70, [brokenIssue]))),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const redraw = vi.fn(async () => {});
    const rerender = vi.fn(async () => "v1.mp4");

    await runQcAndRevise(baseInput({ deps, redraw, rerender }));

    expect(redraw).toHaveBeenCalledWith(SHOT_A.id, "tranh sai trang phục");
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it("vòng revise mà không định vị được shot nào (issue không khớp shot nào) → dừng vòng sửa, không gọi rerender", async () => {
    const unlocatableIssue = issue(9999, 10000); // ngoài mọi shot của video
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async () => machine(70)),
      reviewWindow: vi.fn(async () => verdict(70, [unlocatableIssue])),
      patchEdl: vi.fn(),
    };
    const rerender = vi.fn();

    const result = await runQcAndRevise(baseInput({ deps, rerender }));

    expect(result.decision).toBe("revise");
    expect(result.rounds).toBe(0);
    expect(rerender).not.toHaveBeenCalled();
    expect(deps.patchEdl).not.toHaveBeenCalled();
  });

  it("QC máy trượt (silence) ở mọi vòng, không có lỗi AI định vị được shot → giữ nguyên bản đầu, decision revise", async () => {
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async () => machine(70, false)),
      reviewWindow: vi.fn(async () => verdict(95)),
      patchEdl: vi.fn(),
    };
    const result = await runQcAndRevise(baseInput({ deps, rerender: vi.fn() }));
    expect(result.decision).toBe("revise");
    expect(result.file).toBe("v0.mp4");
  });

  it("dùng ngưỡng tuỳ biến (thresholds) truyền vào decide", async () => {
    const deps: RunQcAndReviseDeps = {
      machineQc: vi.fn(async () => machine(85)),
      reviewWindow: vi.fn(async () => verdict(85)),
      patchEdl: vi.fn(),
    };
    const result = await runQcAndRevise(baseInput({ deps, rerender: vi.fn(), thresholds: { ...DEFAULT_QC_THRESHOLDS, pass: 80 } }));
    expect(result.decision).toBe("publish");
  });
});
