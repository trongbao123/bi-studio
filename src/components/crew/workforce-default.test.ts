import { describe, expect, it } from "vitest";
import { defaultWorkforceRun, readWorkforceControls, type WorkforceRow } from "./workforce-model";

const writer: WorkforceRow = {
  id: "writer", title: "Writer", department: "development", departmentLabel: "Nội dung",
  active: true, currentWorker: null, primaryAi: "Claude", bottleneck: false, jobs7d: 0,
  currentJob: { id: 9, videoId: 3, title: "Episode", summary: null, startedAt: "2026-12-02T08:22:00.000Z" },
};

describe("Workforce first view", () => {
  it("shows the compact role list and selects a concrete active attempt", () => {
    expect(readWorkforceControls(new URLSearchParams()).view).toBe("roles");
    expect(defaultWorkforceRun([{ ...writer, active: false }, { ...writer, id: "qc", currentJob: undefined }])).toBeUndefined();
    expect(defaultWorkforceRun([writer])).toEqual({ roleId: "writer", runId: "9" });
  });

  it("prioritizes the measured bottleneck during execution, then the longest known live wait", () => {
    const qc: WorkforceRow = { ...writer, id: "qc", currentJob: { ...writer.currentJob!, id: 11, startedAt: "2026-12-02T07:22:00.000Z" } };
    expect(defaultWorkforceRun([writer, qc])).toEqual({ roleId: "qc", runId: "11" });
    expect(defaultWorkforceRun([{ ...writer, bottleneck: true }, qc])).toEqual({ roleId: "writer", runId: "9" });
  });
});
