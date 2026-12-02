import { describe, expect, it } from "vitest";
import { failedImageSceneLink, historyMatrixRows, qcIssuesByShot, sceneMatrixScope } from "./scene-matrix";

import type { QcIssue } from "./qc-types";

const runUrl = "https://github.com/example/studio/actions/runs/123";
const failed = { id: 81, videoId: 7, role: "image-artist", status: "failed", runUrl, output: { sceneImageFailure: { v: 1, shotId: "s0002" } } } as const;
const current = { videoId: 7, runUrl, imageJobId: 81 };
const director = { id: 14, videoId: 7, role: "director", status: "done", runUrl, output: { v: 1, start: [0, 3], end: [3, 9], kind: ["m", "a"], text: ["", "Recorded narration"] } } as const;

describe("Scene Matrix evidence", () => {
  it("rejects a stale progress marker and malformed attempt IDs before querying jobs", () => {
    expect(sceneMatrixScope({ videoId: 7, runUrl, progress: { sceneMatrix: { runUrl: runUrl + "4", directorJobId: 14 } } }))
      .toEqual({ videoId: 7, runUrl });
    expect(sceneMatrixScope({ videoId: 7, runUrl, progress: { sceneMatrix: { runUrl, imageJobId: 81, directorJobId: "14" } } }))
      .toEqual({ videoId: 7, runUrl, imageJobId: 81, directorJobId: undefined });
  });
  it("links a failed image shot only to its recorded attempt in the current run", () => {
    expect(failedImageSceneLink({ scope: current, job: failed, shotId: "s0002" }))
      .toBe("/studio/crew?role=image-artist&tab=execution&run=81");
    expect(failedImageSceneLink({ scope: current, job: failed, shotId: "s0003" })).toBeNull();
    expect(failedImageSceneLink({ scope: { ...current, imageJobId: 82 }, job: failed, shotId: "s0002" })).toBeNull();
    expect(failedImageSceneLink({ scope: { ...current, runUrl: runUrl + "4" }, job: failed, shotId: "s0002" })).toBeNull();
    expect(failedImageSceneLink({ scope: current, job: { ...failed, output: null }, shotId: "s0002" })).toBeNull();
    expect(failedImageSceneLink({ scope: current, job: { ...failed, videoId: 9 }, shotId: "s0002" })).toBeNull();
  });

  it("indexes the first matching issue for each shot only on the current export", () => {
    const first: QcIssue = { at: 1, until: 3, criterion: "visualMatch", severity: "minor", note: "First", suggestion: "", shotIds: ["s0000", "s0002"] };
    const second: QcIssue = { ...first, note: "Second", shotIds: ["s0002", "s0003"] };
    const qc = { sourceAssetId: 33, issues: [first, second, { ...first, shotIds: undefined }] };
    expect([...qcIssuesByShot(33, qc)]).toEqual([["s0000", first], ["s0002", first], ["s0003", second]]);
    expect(qcIssuesByShot(34, qc).size).toBe(0);
    expect(qcIssuesByShot(undefined, { issues: [first] }).size).toBe(0);
  });

  it("projects only the exact completed Director snapshot, preserving unknown narration and render cells", () => {
    const scope = { videoId: 7, runUrl, directorJobId: 14 };
    expect(historyMatrixRows({ scope, job: director })).toEqual([{ shotId: "s0000", script: false }, { shotId: "s0001", script: true }]);
    expect(historyMatrixRows({ scope: { ...scope, directorJobId: 19 }, job: director })).toEqual([]);
    expect(historyMatrixRows({ scope: { ...scope, runUrl: null }, job: director })).toEqual([]);
    expect(historyMatrixRows({ scope, job: { ...director, output: { ...director.output, end: [3] } } })).toEqual([]);
  });
});
