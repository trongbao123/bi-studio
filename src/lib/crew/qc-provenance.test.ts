import { describe, expect, it } from "vitest";
import type { VideoQc } from "@/db/schema";
import { assistantProposals } from "./ai-editing";
import type { ManualSource } from "./edl-draft";
import { defaultEdl } from "./edl";
import { bindExportQc } from "./qc-provenance";

const introSeconds = 6.25;
const shots = [{ id: "first", start: 0, end: 6 }, { id: "second", start: 6, end: 12 }];
const source: ManualSource = {
  version: 1, channel: "chuyen-doi", assetId: 123, bodyOffset: introSeconds, seconds: 12, shots, cues: [],
  edl: defaultEdl(shots, "chuyen-doi"),
};
const bodyQc: VideoQc = {
  score: 80, decision: "approval", rounds: 0, aiCoverage: 1,
  byCriterion: { visualMatch: 50, pacing: 90, characterConsistency: null, voice: 90, musicSfx: 90, retentionRisk: 90, subtitles: 90, technical: 90 },
  issues: [{ at: 7, until: 8, criterion: "visualMatch", severity: "minor", note: "Cảnh ban đêm quá sáng", suggestion: "grade: night" }],
};

describe("export-bound QC timestamps", () => {
  it("shifts QC from the body to the exact preview timestamp and preserves the correct shot", () => {
    const qc = bindExportQc({ qc: bodyQc, assetId: 123, timing: { kind: "body", exportBodyOffset: introSeconds } });
    expect(qc.issues[0]).toMatchObject({ at: 13.25, until: 14.25 });
    const [proposal] = assistantProposals({ source, qc, ops: [] });
    expect(proposal).toMatchObject({
      issue: { at: 13.25, until: 14.25 }, operation: { type: "setGrade", shotId: "second", grade: "night" },
    });
    expect(bodyQc.issues[0].at).toBe(7);
  });

  it("preserves timing from QC that already included the intro, and hides ambiguous older evidence", () => {
    const fullQc = { ...bodyQc, issues: [{ ...bodyQc.issues[0], at: 13.25, until: 14.25 }] };
    const qc = bindExportQc({ qc: fullQc, assetId: 123, timing: { kind: "export" } });
    expect(qc).toMatchObject({ sourceAssetId: 123, issueTimebase: "export", issues: fullQc.issues });
    expect(assistantProposals({ source, qc: { ...fullQc, sourceAssetId: 123 }, ops: [] })).toEqual([]);
  });

  it("keeps body timestamps when the intro was skipped", () => {
    const qc = bindExportQc({ qc: bodyQc, assetId: 123, timing: { kind: "body", exportBodyOffset: 0 } });
    expect(qc.issues).toEqual(bodyQc.issues);
  });
});
