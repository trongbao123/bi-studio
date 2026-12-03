import { describe, expect, it } from "vitest";
import { opensWorkforceMatrix, filterWorkforce, observedRoleActivity, recentSuccessRatio, sortWorkforce, type WorkforceRow } from "./workforce-model";

const writer: WorkforceRow = {
  id: "writer",
  title: "Biên kịch",
  department: "development",
  departmentLabel: "Phát triển nội dung",
  primaryAi: "Claude CLI",
  currentWorker: null,
  active: false,
  jobs7d: 7,
  bottleneck: false,
};

describe("Workforce", () => {
  it("opens a render graph by default and preserves roster and execution deep links", () => {
    expect(opensWorkforceMatrix({})).toBe(false);
    expect(opensWorkforceMatrix({ video: "10000" })).toBe(false);
    expect(opensWorkforceMatrix({ video: "10000", role: "director", run: "36" })).toBe(true);
    expect(opensWorkforceMatrix({ view: "table" })).toBe(true);
    expect(opensWorkforceMatrix({ q: "writer" })).toBe(true);
  });

  it("searches Vietnamese role names without accents, with whitespace and case ignored", () => {
    expect(filterWorkforce([writer], { search: " BIEN KICH ", status: "all" })).toEqual([writer]);
  });

  it("matches configured and actual workers while applying an independent activity filter", () => {
    const active = { ...writer, active: true, currentWorker: "gemini-cli" };
    expect(filterWorkforce([active], { search: "gemini", status: "active" })).toEqual([active]);
    expect(filterWorkforce([active], { search: "Claude", status: "idle" })).toEqual([]);
  });

  it("does not treat queued work as executing or substitute configured AI for an unknown worker", () => {
    expect(observedRoleActivity({ status: "queued", model: "queued-model" })).toEqual({ active: false, currentWorker: null });
    expect(observedRoleActivity({ status: "running", model: null })).toEqual({ active: true, currentWorker: null });
  });

  it("prioritizes live and failed roles, then follows production department order", () => {
    const qc: WorkforceRow = { ...writer, id: "qc", department: "post", issue: "failed", averageSeconds: 30 };
    const director: WorkforceRow = { ...writer, id: "director", department: "production", active: true };
    const producer: WorkforceRow = { ...writer, id: "producer", department: "management" };
    const rows = [writer, producer, qc, director];
    expect(sortWorkforce(rows, "activity").map(({ id }) => id)).toEqual(["director", "qc", "producer", "writer"]);
    expect(sortWorkforce(rows, "duration")[0]?.id).toBe("qc");
    expect(filterWorkforce(rows, { search: "", status: "problem" })).toEqual([qc]);
  });

  it("uses only terminal attempts with a determinate outcome for recent success", () => {
    expect(recentSuccessRatio(["done", "returned", "failed", "queued", "running", "skipped"])).toEqual({ successful: 1, attempts: 3 });
    expect(recentSuccessRatio(["queued", "skipped"])).toBeNull();
  });
});
