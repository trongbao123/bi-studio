import { describe, expect, it } from "vitest";
import { executionElapsedMs, inspectorHref, inspectorWidth, parseInspectorSelection, workflowRunLink } from "./workforce-inspector-model";

describe("Workforce inspector", () => {
  it("preserves the matrix refinements when closing inspector and clearing its attempt selection", () => {
    const query = new URLSearchParams("role=writer&tab=logs&run=83&search=Claude&sort=state&view=org");
    expect(inspectorHref(query, { close: true })).toBe("/studio/crew?search=Claude&sort=state&view=org");
    expect(inspectorHref(query, { tab: "configuration" })).toBe("/studio/crew?role=writer&tab=configuration&run=83&search=Claude&sort=state&view=org");
  });

  it("accepts only defined tabs and positive safe execution identifiers", () => {
    expect(parseInspectorSelection("execution", "83")).toEqual({ tab: "execution", runId: 83 });
    expect(parseInspectorSelection(["execution"], "83.1")).toEqual({ tab: "overview", runId: undefined });
    expect(parseInspectorSelection("made-up", "1e3")).toEqual({ tab: "overview", runId: undefined });
  });

  it("accepts only GitHub Actions run links with no credentials or opaque query", () => {
    const run = "https://github.com/example/studio/actions/runs/123";
    expect(workflowRunLink(run)).toBe(run);
    expect(workflowRunLink(run + "?token=private")).toBeNull();
    expect(workflowRunLink("https://github.com@example.com/actions/runs/123")).toBeNull();
    expect(workflowRunLink("javascript:alert(1)")).toBeNull();
  });

  it("measures elapsed time from recorded start and end only", () => {
    const start = new Date("2026-04-03T09:00:00Z");
    const finished = new Date("2026-04-03T09:00:30Z");
    expect(executionElapsedMs(start, finished)).toBe(30_000);
    expect(executionElapsedMs(start, null)).toBeNull();
    expect(executionElapsedMs(finished, start)).toBeNull();
  });

  it("restores only supported panel widths", () => {
    expect(inspectorWidth("448")).toBe(448);
    expect(inspectorWidth("9000")).toBe(480);
    expect(inspectorWidth("garbage")).toBe(416);
  });
});
