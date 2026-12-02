import { describe, expect, it } from "vitest";
import { readWorkforceControls, workforceRoleUrl, workforceSelection } from "./workforce-model";

describe("Workforce controls", () => {
  it("retains independent controls in inspector URLs and clears stale inspector state", () => {
    const current = new URLSearchParams("q=Gemini&status=active&view=cards&sort=jobs&role=writer&tab=log&run=5");
    expect(readWorkforceControls(current)).toEqual({ search: "Gemini", status: "active", view: "cards", sort: "jobs" });
    expect(workforceRoleUrl(current, "qc")).toBe("/studio/crew?q=Gemini&status=active&view=cards&sort=jobs&role=qc");
  });

  it("normalizes unknown values and ignores selections outside the visible filtered set", () => {
    expect(readWorkforceControls(new URLSearchParams("status=unknown&view=unknown&sort=unknown")))
      .toEqual({ search: "", status: "all", view: "table", sort: "activity" });
    expect(workforceSelection(new Set(["writer", "qc"]), [{ id: "qc" }])).toEqual(["qc"]);
  });
});
