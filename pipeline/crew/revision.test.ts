import { mkdtemp, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai";
import type { TextProvider } from "@/lib/ai/types";
import { defaultEdl, shotIdOf, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { DEFAULT_QC_THRESHOLDS } from "@/lib/crew/qc-score";
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import type { CrewJobCtx, CrewRecorder } from "../crew";
import type { MachineQc } from "../qc-machine";
import { issuesToShots, runQcAndRevise, type RunQcAndReviseDeps, type RunQcAndReviseInput } from "./revision";
import { KAGGLE_FAILURE_REASONS, KAGGLE_STAGE } from "./qc-infra-failure";
import type { ReviewBatchFn } from "./qc-kaggle-review";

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

describe("runQcAndRevise — QC AI thiếu vì hạ tầng", () => {
  /** Recorder ghi lại cách đóng lượt `qc` để kiểm tra cả trạng thái lẫn điểm lưu vào crew_jobs. */
  function recordingRecorder() {
    const done = vi.fn(async () => {});
    const returned = vi.fn(async () => {});
    const recorder = { start: vi.fn(async () => ({ done, returned, fail: vi.fn(async () => {}), skip: vi.fn(async () => {}) })) } as unknown as CrewRecorder;
    return { recorder, done, returned };
  }

  it("Gemini hết quota ở mọi cửa sổ, QC máy đạt → approval (Chờ duyệt), lượt qc `done` không điểm — không held", async () => {
    const { recorder, done, returned } = recordingRecorder();
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl, machineQc: async () => machine(95), patchEdl: vi.fn(),
      reviewWindow: async () => { throw new QuotaExhaustedError("hết lượt"); } };

    const result = await runQcAndRevise(baseInput({ deps, recorder, policy: "auto", thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("approval");
    expect(result.score).toBeNull();
    expect(result.aiCoverage).toBe(0);
    expect(returned).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ summary: expect.stringContaining("chưa chấm được"), score: undefined,
      output: expect.objectContaining({ aiCoverage: 0, windowFailures: [expect.objectContaining({ reason: "hết hạn mức QC" })] }) }));
  });

  it("hết quota ở cửa sổ đầu → các cửa sổ sau bỏ qua luôn, không gọi Gemini/tạo proxy tiếp (video 1 tiếng)", async () => {
    const { recorder } = recordingRecorder();
    const reviewWindow = vi.fn(async () => { throw new QuotaExhaustedError("hết lượt"); });
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl, machineQc: async () => machine(95), patchEdl: vi.fn(), reviewWindow };

    const result = await runQcAndRevise(baseInput({ deps, recorder, seconds: 3600, policy: "auto", thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("approval");
    expect(reviewWindow.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("QC máy trượt thì hạ tầng thiếu QC AI không cứu được: vẫn vào vòng sửa/giữ như thường", async () => {
    const { recorder } = recordingRecorder();
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl, machineQc: async () => machine(40, false), patchEdl: vi.fn(),
      reviewWindow: async () => { throw new QuotaExhaustedError("hết lượt"); } };

    const result = await runQcAndRevise(baseInput({ deps, recorder, thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("held");
  });

  it("cửa sổ skip vì lỗi KHÔNG phải hạ tầng (biên bản sai định dạng) → vẫn held, không cho qua", async () => {
    const { recorder, returned } = recordingRecorder();
    const { QcShapeError } = await import("@/lib/ai/gemini-video");
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl, machineQc: async () => machine(95), patchEdl: vi.fn(),
      reviewWindow: async () => { throw new QcShapeError("sai"); } };

    const result = await runQcAndRevise(baseInput({ deps, recorder, thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("held");
    expect(returned).toHaveBeenCalled();
  });

  it("một cửa sổ hạ tầng + một cửa sổ lỗi định dạng → held (chỉ qua khi MỌI cửa sổ thiếu đều do hạ tầng)", async () => {
    const { recorder } = recordingRecorder();
    const { QcShapeError } = await import("@/lib/ai/gemini-video");
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl, machineQc: async () => machine(95), patchEdl: vi.fn(),
      reviewWindow: async (window) => { throw window.from === 0 ? new QuotaExhaustedError("hết lượt") : new QcShapeError("sai"); } };

    const result = await runQcAndRevise(baseInput({ deps, recorder, seconds: 1200, thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("held");
  });
});

describe("runQcAndRevise", () => {
  it("vòng 0 điểm 70 (revise) → patch + rerender đúng shot → vòng 1 điểm 92 → publish, rounds 1", async () => {
    const patchedEdl: Edl = { ...defaultEdl([SHOT_A], "lich-su"), notes: "vá" };
    const brokenIssue = issue(52, 58);
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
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

    expect(result).toEqual({ file: "v1.mp4", decision: "publish", score: 92, editorialFloor: 92, byCriterion: expect.any(Object), machinePass: true, aiCoverage: 1, sampledWindows: expect.any(Array), rounds: 1, issues: [], machineProblems: [] });
    expect(rerender).toHaveBeenCalledTimes(1);
    expect(started.filter((s) => s.role === "qc").map((s) => s.attempt)).toEqual([1, 2]);
    expect(started.filter((s) => s.role === "film-editor").map((s) => s.attempt)).toEqual([1]);
  });

  it("review vòng 2 minor-2: patchEdl vá xong → deps.lockStillArt ÁP LẠI trên EDL đã vá TRƯỚC khi rerender (patchEdl không biết chính sách máy quay cảnh tranh, có thể đặt lại push_in/pan_right)", async () => {
    const patchedEdl: Edl = { ...defaultEdl([SHOT_A], "lich-su"), notes: "vá (có thể lại push_in cho cảnh tranh)" };
    const lockedEdl: Edl = { ...patchedEdl, notes: "vá, đã ép lại camera đứng yên" };
    const brokenIssue = issue(52, 58);
    const lockStillArt = vi.fn((edl: Edl) => {
      expect(edl).toBe(patchedEdl); // áp lên ĐÚNG edl patchEdl vừa trả, không phải edl vòng trước
      return lockedEdl;
    });
    const deps: RunQcAndReviseDeps = {
      lockStillArt,
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 92 : 70)),
      reviewWindow: vi.fn(async (_w, file) => (file === "v1.mp4" ? verdict(92) : verdict(70, [brokenIssue]))),
      patchEdl: vi.fn(async () => ({ edl: patchedEdl, failed: false })),
    };
    const rerender = vi.fn(async (_shotIds: string[], edl: Edl) => {
      expect(edl).toBe(lockedEdl); // rerender phải dùng bản ĐÃ ÉP LẠI, không phải bản patchEdl gốc
      return "v1.mp4";
    });

    await runQcAndRevise(baseInput({ deps, rerender }));

    expect(lockStillArt).toHaveBeenCalledTimes(1);
    expect(rerender).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("một cửa sổ thiếu chuẩn nhịp dựng dù điểm toàn phim cao, có lỗi định vị: %s", async (located) => {
    const pacingIssue = issue(52, 58, { severity: "minor", criterion: "pacing" });
    const weakWindow = verdict(100, located ? [pacingIssue] : []);
    weakWindow.scores.pacing = 65;
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(100)),
      reviewWindow: vi.fn(async (window, file) => window.from === 0 && file === "v0.mp4" ? weakWindow : verdict(100)),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");
    const result = await runQcAndRevise(baseInput({ seconds: 1200, deps, rerender }));
    expect(result.score).toBeGreaterThan(90);
    if (located) {
      expect(result.decision).toBe("publish");
      expect(result.editorialFloor).toBe(100);
      expect(rerender).toHaveBeenCalledWith([SHOT_A.id], expect.anything());
    } else {
      expect(result.decision).toBe("held");
      expect(result.editorialFloor).toBe(65);
      expect(result.errorReason).toContain("pacing");
      expect(result.issues).toEqual([]);
      expect(rerender).not.toHaveBeenCalled();
    }
  });

  it("trả lỗi QC máy về đúng cảnh dù AI chấm cao, rồi giữ bản đã sửa", async () => {
    const frozen = issue(52, 55, { criterion: "technical", note: "Khựng hình", suggestion: "Dựng lại chuyển động" });
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => file === "v0.mp4"
        ? { pass: false, technicalScore: 95, problems: [{ kind: "freeze" as const, note: frozen.note, issue: frozen }] }
        : machine(91)),
      reviewWindow: vi.fn(async (_w, file) => verdict(file === "v0.mp4" ? 99 : 91)),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");
    const result = await runQcAndRevise(baseInput({ deps, rerender }));
    expect(rerender).toHaveBeenCalledWith([SHOT_A.id], expect.any(Object));
    expect(result).toMatchObject({ file: "v1.mp4", decision: "publish", machinePass: true, rounds: 1 });
  });

  it("giữ bản đạt thay cho bản điểm cao hơn nhưng còn lỗi dựng nghiêm trọng", async () => {
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(99)),
      reviewWindow: vi.fn(async (_window, file) => file === "v0.mp4" ? verdict(99, [issue(52, 58)]) : verdict(91)),
      patchEdl: vi.fn(async ({ edl }) => ({ edl, failed: false })),
    };
    const result = await runQcAndRevise(baseInput({ deps }));
    expect(result).toMatchObject({ file: "v1.mp4", decision: "publish", issues: [] });
  });

  it("dừng và trả việc khi editor không tạo được bản sửa", async () => {
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(95)),
      reviewWindow: vi.fn(async () => verdict(95, [issue(52, 58)])),
      patchEdl: vi.fn(async ({ edl }) => ({ edl, failed: true })),
    };
    const rerender = vi.fn();
    const result = await runQcAndRevise(baseInput({ deps, rerender }));
    expect(result).toMatchObject({ file: "v0.mp4", decision: "held", rounds: 0 });
    expect(result.errorReason).toContain(SHOT_A.id);
    expect(rerender).not.toHaveBeenCalled();
  });

  it("vòng 1 điểm 65 (< 70 vòng 0) → bản trả về là file vòng 0; sau vòng 2 vẫn <80 → held, rounds 2", async () => {
    const brokenIssue = issue(52, 58);
    const scoreByFile: Record<string, number> = { "v0.mp4": 70, "v1.mp4": 65, "v2.mp4": 68 };
    const nextFile: Record<string, string> = { "v0.mp4": "v1.mp4", "v1.mp4": "v2.mp4" };
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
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

  it("QC xem lại toàn bộ bản xuất sau khi vá đúng một cảnh", async () => {
    const shotA: DirectorShot = { id: "sA", start: 50, end: 60 };
    const shotB: DirectorShot = { id: "sB", start: 650, end: 660 };
    const brokenIssue = issue(52, 58, { shotIds: ["sA"] });
    const scoreOf = (window: { from: number }, file: string) => (window.from === 0 ? (file === "v1.mp4" ? 92 : 70) : 70);
    const reviewWindow = vi.fn(async (window: { from: number; to: number }, file: string) => verdict(scoreOf(window, file), window.from === 0 && file === "v0.mp4" ? [brokenIssue] : []));
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 92 : 70)),
      reviewWindow,
      patchEdl: vi.fn(async (o) => ({ edl: { ...o.edl, notes: "vá" }, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");

    const result = await runQcAndRevise(baseInput({ shots: [shotA, shotB], edl: defaultEdl([shotA, shotB], "lich-su"), seconds: 700, deps, rerender }));

    expect(reviewWindow.mock.calls.map(([w, file]) => `${w.from}@${file}`)).toEqual(["0@v0.mp4", "600@v0.mp4", "0@v1.mp4", "600@v1.mp4"]);
    expect(result.decision).toBe("held");
  });

  it("critical #2 — cold open: lỗi SAU cold open trừ openSeconds để về đúng shot narration; cửa sổ soát lại cộng openSeconds + luôn gồm [0,openSeconds]", async () => {
    const shotX: DirectorShot = { id: "sX", start: 0, end: 10 }; // giây NARRATION (0 = sau cold open)
    const coldOpen = { seconds: 20, shotIds: ["sX"] }; // cold open 20s đứng trước narration trong file
    // Lỗi ở giây 25 CỦA FILE (sau cold open 20s) → phải trừ 20 để thành giây 5 NARRATION, khớp shotX [0,10).
    const afterColdOpenIssue = issue(25, 28);
    const scoreOf = (window: { from: number }, file: string) => (window.from === 0 ? (file === "v1.mp4" ? 92 : 70) : 70);
    const reviewWindow = vi.fn(async (window: { from: number; to: number }, file: string) =>
      verdict(scoreOf(window, file), window.from === 0 && file === "v0.mp4" ? [afterColdOpenIssue] : []),
    );
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 92 : 70)),
      reviewWindow,
      patchEdl: vi.fn(async (o) => {
        expect(o.shots).toEqual([shotX]); // patchEdl chỉ nhận shots đạo diễn (narration), không có khái niệm cold open
        return { edl: { ...o.edl, notes: "vá" }, failed: false };
      }),
    };
    const rerender = vi.fn(async (shotIds: string[]) => {
      expect(shotIds).toEqual(["sX"]); // suy đúng shotX dù mốc lỗi là giây file (25), không phải giây narration (5)
      return "v1.mp4";
    });

    const result = await runQcAndRevise(baseInput({ shots: [shotX], edl: defaultEdl([shotX], "lich-su"), seconds: 620, coldOpen, deps, rerender }));

    expect(reviewWindow.mock.calls.map(([w, file]) => `${w.from}@${file}`)).toEqual(["0@v0.mp4", "600@v0.mp4", "0@v1.mp4", "600@v1.mp4"]);
    expect(result.decision).toBe("held");
  });

  it("critical #2 — cold open: lỗi NẰM TRONG cold open (mốc file < openSeconds) → gắn thẳng vào coldOpen.shotIds, không suy theo giây narration", async () => {
    const shotX: DirectorShot = { id: "sX", start: 0, end: 10 };
    const shotY: DirectorShot = { id: "sY", start: 10, end: 20 };
    const coldOpen = { seconds: 20, shotIds: ["sY"] }; // cold open chỉ dùng lại shotY, không dùng shotX
    // Lỗi ở giây 5 CỦA FILE (bên trong cold open) — nếu trừ thẳng openSeconds sẽ ra giây -15 (vô nghĩa) hoặc
    // nếu không xử lý gì sẽ khớp nhầm sang shotX (narration giây 5 nằm trong shotX [0,10)) — PHẢI gắn vào shotY.
    const insideColdOpenIssue = issue(5, 8);
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(70)),
      reviewWindow: vi.fn(async () => verdict(70, [insideColdOpenIssue])),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const rerender = vi.fn(async (shotIds: string[]) => {
      expect(shotIds).toEqual(["sY"]);
      return "v1.mp4";
    });

    await runQcAndRevise(baseInput({ shots: [shotX, shotY], edl: defaultEdl([shotX, shotY], "lich-su"), seconds: 40, coldOpen, deps, rerender }));

    expect(rerender.mock.calls.length).toBeGreaterThan(0);
    for (const call of rerender.mock.calls) expect(call[0]).toEqual(["sY"]); // mọi lần vá đều ra đúng shotY, không lệch sang shotX
  });

  it("lỗi visualMatch trên shot → gọi redraw đúng shot kèm ghi chú lỗi, trước khi patchEdl/rerender", async () => {
    const brokenIssue = issue(52, 58, { note: "tranh sai trang phục" });
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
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

  it("vòng revise mà không định vị được shot nào (issue không khớp shot nào) → dừng vòng sửa NGAY, decision held (KHÔNG leak revise), không gọi rerender", async () => {
    const unlocatableIssue = issue(9999, 10000); // ngoài mọi shot của video
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(70)),
      reviewWindow: vi.fn(async () => verdict(70, [unlocatableIssue])),
      patchEdl: vi.fn(),
    };
    const rerender = vi.fn();

    const result = await runQcAndRevise(baseInput({ deps, rerender }));

    expect(result.decision).toBe("held");
    expect(result.rounds).toBe(0);
    expect(rerender).not.toHaveBeenCalled();
    expect(deps.patchEdl).not.toHaveBeenCalled();
  });

  it("QC máy trượt (silence) ở mọi vòng, không có lỗi AI định vị được shot → giữ nguyên bản đầu, decision held (không leak revise), giữ lỗi QC máy trong machineProblems", async () => {
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(70, false)),
      reviewWindow: vi.fn(async () => verdict(95)),
      patchEdl: vi.fn(),
    };
    const result = await runQcAndRevise(baseInput({ deps, rerender: vi.fn() }));
    expect(result.decision).toBe("held");
    expect(result.file).toBe("v0.mp4");
    expect(result.machineProblems).toEqual([{ kind: "duration", note: "lệch thời lượng" }]);
  });

  it("dùng ngưỡng tuỳ biến (thresholds) truyền vào decide", async () => {
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(85)),
      reviewWindow: vi.fn(async () => verdict(85)),
      patchEdl: vi.fn(),
    };
    const result = await runQcAndRevise(baseInput({ deps, rerender: vi.fn(), thresholds: { ...DEFAULT_QC_THRESHOLDS, pass: 80 } }));
    expect(result.decision).toBe("publish");
  });

  it("ưu tiên bản QC MÁY ĐẠT dù điểm AI thấp hơn bản QC máy trượt điểm cao — critical #4", async () => {
    // Vòng 0: QC máy ĐẠT, điểm AI 65 (revise) → vá, dựng lại. Vòng 1: QC máy TRƯỢT nhưng điểm AI cao hơn (95)
    // — không được chọn vòng 1 làm bản tốt nhất chỉ vì điểm AI cao hơn; QC máy là lớp chặn cứng (spec §8.1).
    const brokenIssue = issue(52, 58);
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 100 : 65, file !== "v1.mp4")),
      reviewWindow: vi.fn(async (_w, file) => (file === "v1.mp4" ? verdict(95) : verdict(65, [brokenIssue]))),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");

    const result = await runQcAndRevise(baseInput({ deps, rerender }));

    expect(result.file).toBe("v0.mp4");
    expect(result.score).toBe(65);
  });

  it("important #4 — vòng CUỐI tệ hơn (reject) nhưng bản giữ lại là vòng trước (light_fix) → decision held, KHÔNG trả 'reject' của vòng cuối bị loại", async () => {
    // Vòng 0: điểm 85 (light_fix, round<1) → vá, dựng lại. Vòng 1: điểm rơi về 20 (reject, dưới ngưỡng revise)
    // — vòng 1 THUA so sánh (điểm thấp hơn) nên bị loại, bản giữ lại vẫn là vòng 0. Quyết định trả ra phải
    // khớp bản ĐANG GIỮ (vòng 0, "light_fix" — chưa phải trạng thái dừng → `held`), không phải "reject" của
    // vòng 1 (file đã bị loại, không phải bản đang cất).
    const brokenIssue = issue(52, 58);
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 20 : 85)),
      reviewWindow: vi.fn(async (_w, file) => (file === "v1.mp4" ? verdict(20) : verdict(85, [brokenIssue]))),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");

    const result = await runQcAndRevise(baseInput({ deps, rerender }));

    expect(result.file).toBe("v0.mp4");
    expect(result.score).toBe(85);
    expect(result.decision).toBe("held");
    expect(result.rounds).toBe(1);
  });

  it("disk — vòng giữa (không phải vòng 0) bị vòng sau vượt qua → xoá bản cũ đó; KHÔNG BAO GIỜ xoá file gốc vòng 0", async () => {
    const brokenIssue = issue(52, 58);
    // v0 (gốc) → v1 (thắng v0, còn vòng sau) → v2 (thắng v1, publish) — "v1.mp4" bị v2 vượt qua PHẢI bị xoá;
    // "v0.mp4" (gốc) dù cũng bị vượt qua (60 < 75) KHÔNG được đưa cho `discardRound` (không do `rerender` tạo).
    const scoreByFile: Record<string, number> = { "v0.mp4": 60, "v1.mp4": 75, "v2.mp4": 95 };
    const nextFile: Record<string, string> = { "v0.mp4": "v1.mp4", "v1.mp4": "v2.mp4" };
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(100)),
      reviewWindow: vi.fn(async (_w, file) => verdict(scoreByFile[file], file !== "v2.mp4" ? [brokenIssue] : [])),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    let file = "v0.mp4";
    const rerender = vi.fn(async () => {
      file = nextFile[file];
      return file;
    });
    const discardRound = vi.fn(async () => {});

    const result = await runQcAndRevise(baseInput({ deps, rerender, discardRound }));

    expect(result.file).toBe("v2.mp4");
    expect(result.decision).toBe("publish");
    expect(discardRound).toHaveBeenCalledTimes(1);
    expect(discardRound).toHaveBeenCalledWith("v1.mp4");
  });

  it("disk — vòng CUỐI điểm thấp hơn bị loại ngay, vòng trước (đang giữ) không bị xoá", async () => {
    const brokenIssue = issue(52, 58);
    const scoreByFile: Record<string, number> = { "v0.mp4": 70, "v1.mp4": 30 };
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => machine(scoreByFile[file])),
      reviewWindow: vi.fn(async (_w, file) => verdict(scoreByFile[file], [brokenIssue])),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    let round = 0;
    const rerender = vi.fn(async () => `v${++round}.mp4`);
    scoreByFile["v2.mp4"] = 30;
    const discardRound = vi.fn(async () => {});

    const result = await runQcAndRevise(baseInput({ deps, rerender, discardRound }));

    expect(result.file).toBe("v0.mp4");
    // "v1.mp4" (vòng 1, điểm 30, thua ngay) phải bị xoá; "v0.mp4" (gốc, đang giữ) không bao giờ được xoá.
    expect(discardRound.mock.calls).toEqual([["v1.mp4"], ["v2.mp4"]]);
  });

  it("vòng sửa ghi crew_jobs film-editor CHỈ với EDL đã vá (shot/lời kể Analyst đọc ở vai director, Task 14 — không gộp vào đây, video dài dễ vượt capOutput 200 KB cắt mất EDL)", async () => {
    const brokenIssue = issue(52, 58);
    const patchedEdl: Edl = { ...defaultEdl([SHOT_A], "lich-su"), notes: "vá" };
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async ({ file }) => machine(file === "v1.mp4" ? 95 : 70)),
      reviewWindow: vi.fn(async (_w, file) => (file === "v1.mp4" ? verdict(95) : verdict(70, [brokenIssue]))),
      patchEdl: vi.fn(async () => ({ edl: patchedEdl, failed: false })),
    };
    const rerender = vi.fn(async () => "v1.mp4");
    const started: { role: string; output?: unknown }[] = [];
    const recorder = {
      start: vi.fn(async (role: string) => ({
        done: vi.fn(async (outcome: { output?: unknown }) => { started.push({ role, output: outcome.output }); }),
        returned: vi.fn(async () => {}),
        fail: vi.fn(async () => {}),
        skip: vi.fn(async () => {}),
      })),
    } as unknown as CrewRecorder;

    await runQcAndRevise(baseInput({ deps, rerender, recorder }));

    const filmEditorCall = started.find((s) => s.role === "film-editor");
    expect(filmEditorCall?.output).toEqual(patchedEdl);
  });

  it("lỗi ném giữa vòng sửa (rerender hỏng) → KHÔNG mất video, giữ bản tốt nhất đã có, decision held, ghi film-editor/qc job tương ứng", async () => {
    const brokenIssue = issue(52, 58);
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl,
      machineQc: vi.fn(async () => machine(70)),
      reviewWindow: vi.fn(async () => verdict(70, [brokenIssue])),
      patchEdl: vi.fn(async (o) => ({ edl: o.edl, failed: false })),
    };
    const boom = new Error("ffmpeg dựng lại cảnh hỏng (đĩa đầy)");
    const rerender = vi.fn(async () => {
      throw boom;
    });
    const { recorder } = fakeRecorder();

    const result = await runQcAndRevise(baseInput({ deps, rerender, recorder }));

    expect(result.file).toBe("v0.mp4");
    expect(result.score).toBe(70);
    expect(result.decision).toBe("held");
    expect(result.rounds).toBe(0);
    expect(result.errorReason).toBe(boom.message);
  });

  it("lỗi ném ngay vòng 0 (machineQc hỏng) → vẫn trả về bản vòng 0 (chưa qua QC), decision held, ghi qc job fail, giữ lại lý do lỗi", async () => {
    const boom = new Error("ffmpeg đo thời lượng hỏng");
    const deps: RunQcAndReviseDeps = { lockStillArt: (edl) => edl, machineQc: vi.fn(async () => { throw boom; }), reviewWindow: vi.fn(), patchEdl: vi.fn() };
    const qcHandle = { done: vi.fn(async () => {}), returned: vi.fn(async () => {}), fail: vi.fn(async () => {}), skip: vi.fn(async () => {}) };
    const recorder = { start: vi.fn(async () => qcHandle) } as unknown as CrewRecorder;

    const result = await runQcAndRevise(baseInput({ deps, rerender: vi.fn(), recorder }));

    expect(result.file).toBe("v0.mp4");
    expect(result.decision).toBe("held");
    expect(result.score).toBeNull();
    expect(qcHandle.fail).toHaveBeenCalledWith(boom);
    expect(result.errorReason).toBe(boom.message);
  });
});

it("retries only the failed Gemini window and records proxy failures without raw stderr", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "qc-window-"));
  const proxyApi = await import("../qc-proxy");
  const gemini = await import("@/lib/ai/gemini-video");
  const overrides = await import("@/lib/crew/overrides");
  const proxy = vi.spyOn(proxyApi, "makeProxy").mockImplementation(async (_file, out, window) => {
    if (window.from === 0 && window.to === 300) throw new Error("ENOSPC secret-in-stderr");
    await writeFile(out, "proxy");
    if (window.to - window.from === 600) await truncate(out, 21 * 1024 * 1024);
    return out;
  });
  const review = vi.spyOn(gemini, "reviewVideoWindow").mockRejectedValueOnce(new Error("ECONNRESET")).mockResolvedValue(verdict(98));
  const config = vi.spyOn(overrides, "loadCrewOverrides").mockResolvedValue({});
  const returned = vi.fn();
  const recorder = { start: async () => ({ returned }) } as unknown as CrewRecorder;
  try {
    const result = await runQcAndRevise(baseInput({ seconds: 1200, file: path.join(directory, "sample.mp4"), recorder, thresholds: DEFAULT_QC_THRESHOLDS,
      deps: { machineQc: async () => machine(98) } }));
    expect(proxy).toHaveBeenCalledTimes(6);
    expect(review).toHaveBeenCalledTimes(4);
    expect(new Set(review.mock.calls.map(([request]) => request.window.from))).toEqual(new Set([300, 600, 900]));
    expect(result.aiCoverage).toBeLessThan(1);
    expect(result.decision).not.toBe("publish");
    expect(returned).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      windowFailures: [{ from: 0, to: 300, reason: "FFmpeg tạo proxy · runner hết dung lượng đĩa" }],
    }));
  } finally {
    proxy.mockRestore();
    review.mockRestore();
    config.mockRestore();
    await rm(directory, { recursive: true, force: true });
  }
});

describe("runQcAndRevise — engine Kaggle (reviewBatch)", () => {
  const recordingRecorder = () => {
    const done = vi.fn(async () => {});
    const returned = vi.fn(async () => {});
    return { done, returned, recorder: { start: vi.fn(async () => ({ done, returned, fail: vi.fn(async () => {}), skip: vi.fn(async () => {}) })) } as unknown as CrewRecorder };
  };
  const depsWith = (reviewBatch: ReviewBatchFn): RunQcAndReviseDeps => ({ lockStillArt: (edl) => edl, machineQc: async () => machine(95), patchEdl: vi.fn(), reviewWindow: vi.fn(), reviewBatch });

  it("Kaggle quá hạn chờ GPU → approval + aiUnavailable kaggle, không held, không gọi reviewWindow/Gemini", async () => {
    const { recorder, returned } = recordingRecorder();
    const reviewBatch: ReviewBatchFn = async ({ windows }) => ({
      reviewedWindows: windows, verdicts: windows.map(() => "skipped" as const),
      failures: windows.map((window) => ({ ...window, reason: `${KAGGLE_STAGE} · ${KAGGLE_FAILURE_REASONS.queueTimeout}` })),
    });
    const deps = depsWith(reviewBatch);

    const result = await runQcAndRevise(baseInput({ deps, recorder, policy: "auto", thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("approval");
    expect(result.aiUnavailable).toBe("kaggle");
    expect(result.score).toBeNull();
    expect(returned).not.toHaveBeenCalled();
    expect(deps.reviewWindow).not.toHaveBeenCalled();
  });

  it("musicSfx/characterConsistency null (không đo được) không làm giảm coverage hay held oan: điểm đạt → publish", async () => {
    const { recorder } = recordingRecorder();
    const good = { ...verdict(95), scores: { ...verdict(95).scores, musicSfx: null, characterConsistency: null } };
    const reviewBatch: ReviewBatchFn = async ({ windows }) => ({ reviewedWindows: windows, verdicts: windows.map(() => good), failures: [] });

    const result = await runQcAndRevise(baseInput({ deps: depsWith(reviewBatch), recorder, policy: "auto", thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.aiCoverage).toBe(1);
    expect(result.byCriterion.musicSfx).toBeNull();
    expect(result.decision).toBe("publish");
  });

  it("pacing null (tiêu chí bắt buộc) thì giữ lại xem — kernel phải luôn trả pacing/retentionRisk/visualMatch", async () => {
    const { recorder } = recordingRecorder();
    const missing = { ...verdict(95), scores: { ...verdict(95).scores, pacing: null } };
    const reviewBatch: ReviewBatchFn = async ({ windows }) => ({ reviewedWindows: windows, verdicts: windows.map(() => missing), failures: [] });

    const result = await runQcAndRevise(baseInput({ deps: depsWith(reviewBatch), recorder, policy: "auto", thresholds: DEFAULT_QC_THRESHOLDS }));

    expect(result.decision).toBe("held");
  });
});
