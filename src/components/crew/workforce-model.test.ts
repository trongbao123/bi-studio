import { describe, expect, it } from "vitest";
import { filterWorkforce, observedRoleActivity, recentSuccessRatio, type WorkforceRow } from "./workforce-model";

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

  it("uses only terminal attempts with a determinate outcome for recent success", () => {
    expect(recentSuccessRatio(["done", "returned", "failed", "queued", "running", "skipped"])).toEqual({ successful: 1, attempts: 3 });
    expect(recentSuccessRatio(["queued", "skipped"])).toBeNull();
  });
});
