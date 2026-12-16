import { describe, expect, it } from "vitest";
import { executionElapsedMs, linkedVideoPreview, recordedRunEvents, inspectorHref, inspectorWidth, parseInspectorSelection, timelineHref, workflowRunLink, workforceEntryHref } from "./workforce-inspector-model";

describe("Workforce inspector", () => {
  it("opens current runs first while leaving the exact issue separately addressable", () => {
    const query = new URLSearchParams("role=critic&run=14&view=table&q=Writer&status=active");
    const row = { id: "writer" as const, currentJob: { id: 12 }, issueRunId: 11 };
    expect(workforceEntryHref(query, row)).toBe("/studio/crew?role=writer&view=table&q=Writer&status=active&tab=execution&run=12");
    expect(inspectorHref(query, { role: "writer", tab: "execution", runId: 11 })).toBe("/studio/crew?role=writer&view=table&q=Writer&status=active&tab=execution&run=11");
    expect(workforceEntryHref(query, { id: "writer", issueRunId: 11 })).toContain("run=11");
    expect(workforceEntryHref(query, { id: "writer" })).not.toContain("run=");
  });

  it("opens the latest recorded successful execution for an idle role", () => {
    const query = new URLSearchParams("view=org&q=Writer");
    expect(workforceEntryHref(query, { id: "writer", latestRecordedRunId: 29 }))
      .toBe("/studio/crew?view=org&q=Writer&role=writer&tab=execution&run=29");
    expect(workforceEntryHref(query, { id: "writer", latestRecordedRunId: 29, currentJob: { id: 31 } })).toContain("run=31");
  });

  it("links the five editing roles only when the video exists", () => {
    for (const role of ["film-editor", "motion", "sound", "colorist", "subtitles"] as const) {
      expect(timelineHref(role, 1300)).toBe("/studio/edit/1300");
    }
    expect(timelineHref("film-editor", 1300, { assetId: 81 })).toBe("/studio/edit/1300?v=81");
    expect(timelineHref("film-editor", 1300, { life: false })).toBe("/studio/edit/1300");
    expect(timelineHref("film-editor", 1300, { assetId: 81, life: true })).toBe("/videos/1300/edit?v=81");
    expect(timelineHref("sound", 1300, { life: true })).toBe("/videos/1300/edit");
    expect(timelineHref("writer", 1300, { life: true })).toBeNull();
    expect(timelineHref("writer", 1300)).toBeNull();
    expect(timelineHref("motion", null)).toBeNull();
  });

  it("preserves the matrix refinements when closing inspector and clearing its attempt selection", () => {
    const query = new URLSearchParams("role=writer&tab=logs&run=83&search=Claude&sort=state&view=org");
    expect(inspectorHref(query, { close: true })).toBe("/studio/crew?search=Claude&sort=state&view=org&panel=closed");
    expect(inspectorHref(new URLSearchParams("panel=closed&view=table"), { role: "writer", tab: "execution", runId: 12 })).not.toContain("panel=");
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

it("pins the linked video preview to a real export and never borrows a missing asset", () => {
  expect(linkedVideoPreview({ id: 12, assets: { "long.mp4": 81, "thumbnail.jpg": 0 } })).toEqual({
    src: "/api/videos/12/long.mp4?v=81", assetId: 81, poster: undefined,
  });
  expect(linkedVideoPreview({ id: 12, assets: { "thumbnail.jpg": 80 } })).toBeNull();
});

it("renders only timestamps actually recorded for the execution", () => {
  const startedAt = new Date("2026-04-03T09:00:00Z");
  expect(recordedRunEvents({ startedAt, finishedAt: null, status: "running" })).toEqual([{ at: startedAt, state: "started" }]);
  expect(recordedRunEvents({ startedAt: null, finishedAt: null, status: "queued" })).toEqual([]);
});
