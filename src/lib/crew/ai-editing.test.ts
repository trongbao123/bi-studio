import { describe, expect, it } from "vitest";
import { assistantProposals, draftFingerprint, planAssistantDecision } from "./ai-editing";
import { defaultEdl } from "./edl";
import type { ManualSource } from "./edl-draft";
import type { QcIssue } from "./qc-types";

const shots = [{ id: "shot-1", start: 0, end: 5 }, { id: "shot-2", start: 5, end: 10 }];
const source: ManualSource = {
  assetId: 42, bodyOffset: 3, seconds: 10, version: 1, channel: "lich-su", shots, cues: [],
  edl: defaultEdl(shots, "lich-su"),
};
const issue: QcIssue = { at: 5, until: 6, criterion: "visualMatch", severity: "minor", note: "Tông màu không khớp cảnh ban đêm", suggestion: "grade: night" };

describe("assistant proposals", () => {
  it("requires evidence explicitly tied to the open export", () => {
    expect(assistantProposals({ source, qc: { sourceAssetId: 41, issues: [issue] }, ops: [] })).toEqual([]);
    expect(assistantProposals({ source, qc: { issues: [issue] }, ops: [] })).toEqual([]);
  });

  it("maps only valid grades on a unique shot in the exact body interval", () => {
    const proposals = assistantProposals({ source, qc: { sourceAssetId: 42, issueTimebase: "export" as const, issues: [
      issue, { ...issue, suggestion: "đổi màu" }, { ...issue, at: 2, until: 3 },
      { ...issue, until: 9 }, { ...issue, shotIds: ["shot-2"] },
    ] }, ops: [] });
    expect(proposals.map((proposal) => proposal.operation)).toEqual([{ type: "setGrade", shotId: "shot-1", grade: "night" }, null, null, null, null]);
  });

  it("does not apply a persisted QC color fix over a newer shot edit", () => {
    const qc = { sourceAssetId: 42, issueTimebase: "export" as const, issues: [issue] };
    const ops = [{ type: "setGrade", shotId: "shot-1", grade: "fire" } as const];
    expect(assistantProposals({ source, qc, ops })[0]?.operation).toBeNull();
  });

  it("applies once and undoes only the exact draft it created", () => {
    const [proposal] = assistantProposals({ source, qc: { sourceAssetId: 42, issueTimebase: "export" as const, issues: [issue] }, ops: [] });
    const applied = planAssistantDecision({ command: "apply", proposal, ops: [], decision: undefined });
    expect(applied).toMatchObject({ ops: [{ type: "setGrade", shotId: "shot-1", grade: "night" }], decision: { outcome: "applied" } });
    if ("error" in applied) throw Error(applied.error);
    expect(planAssistantDecision({ command: "apply", proposal, ops: applied.ops, decision: applied.decision })).toHaveProperty("error");
    expect(planAssistantDecision({ command: "undo", proposal, ops: applied.ops, decision: applied.decision })).toEqual({ ops: [], decision: undefined });
    expect(planAssistantDecision({ command: "undo", proposal, ops: [], decision: applied.decision })).toHaveProperty("error");
    expect(draftFingerprint([{ type: "removeSfx", index: 0 }])).not.toEqual(draftFingerprint([{ index: 1, type: "removeSfx" }]));
    expect(draftFingerprint([{ type: "removeSfx", index: 0 }])).toEqual(draftFingerprint([{ index: 0, type: "removeSfx" }]));
  });
});
