import { describe, expect, it, vi } from "vitest";
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import { DEFAULT_QC_THRESHOLDS } from "@/lib/crew/qc-score";
import type { ReviewBatchFn } from "./qc-kaggle-review";
import { reviewFinalExport } from "./revision";

const engine = vi.hoisted(() => ({ issues: [] as unknown[], scores: {} as Record<string, number>, machineInputs: [] as unknown[] }));

vi.mock("../crew", () => ({
  CrewRecorder: class {
    start() {
      const settle = () => Promise.resolve();

      return Promise.resolve({ done: settle, returned: settle, fail: settle });
    }
  },
}));

vi.mock("./qc-kaggle-review", () => ({
  withVerdictCache: (deps: unknown) => deps,
  configuredEngineDeps: () => {
    const reviewBatch: ReviewBatchFn = ({ windows }) => Promise.resolve({
      engine: "cpu", reviewedWindows: windows, failures: [],
      verdicts: windows.map((window) => verdictAt(window.from)),
    });
    const machineQc = (input: unknown) => {
      engine.machineInputs.push(input);

      return Promise.resolve({ pass: true, technicalScore: 100, problems: [] });
    };

    return { reviewBatch, machineQc };
  },
}));

function verdictAt(from: number): QcWindowVerdict {
  const scores = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) {
    scores[criterion] = engine.scores[criterion] ?? 96;
  }
  const issues = (engine.issues as QcIssue[]).map((found) => ({ ...found, at: from + 1, until: from + 5 }));

  return { scores, issues };
}

function found(criterion: QcCriterion): QcIssue {
  return { at: 0, until: 1, criterion, severity: "major", note: "lỗi thấy được", suggestion: "xem lại" };
}

async function review({ radio, issues }: { radio: boolean; issues: QcIssue[] }) {
  engine.scores = { visualMatch: 40, retentionRisk: 68 };
  engine.issues = issues;

  return reviewFinalExport({ videoId: 1, file: "long.mp4", channel: "chuyen-doi", context: "radio", seconds: 100, cues: [], policy: "approve", thresholds: DEFAULT_QC_THRESHOLDS, radio });
}

describe("QC video radio", () => {
  it("AC-2 hình không khớp lời kể không kéo điểm, không tạo lỗi, không giữ video dù model vẫn báo", async () => {
    const result = await review({ radio: true, issues: [found("visualMatch")] });
    expect(result.decision).toBe("approval");
    expect(result.issues).toEqual([]);
    expect(result.byCriterion.visualMatch).toBeNull();
    expect(result.byCriterion.retentionRisk).toBe(96);
    expect(result.editorialFloor).toBe(96);
  });

  it("AC-1 lỗi hình thấy được vẫn giữ video", async () => {
    const result = await review({ radio: true, issues: [found("visualMatch"), found("technical")] });
    expect(result.decision).toBe("held");
    expect(result.issues.map((entry) => entry.criterion)).toEqual(["technical"]);
  });

  it("AC-1 QC máy được báo là video radio để đo riêng vùng nền", async () => {
    await review({ radio: true, issues: [] });
    expect(engine.machineInputs.at(-1)).toMatchObject({ radio: true });
  });

  it("AC-3 video không phải radio giữ nguyên cách chấm khớp lời kể", async () => {
    const result = await review({ radio: false, issues: [found("visualMatch")] });
    expect(result.decision).toBe("held");
    expect(result.byCriterion.visualMatch).toBe(40);
    expect(result.issues.map((entry) => entry.criterion)).toEqual(["visualMatch"]);
  });
});
