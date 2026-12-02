import { describe, expect, it } from "vitest";
import { assistantProposals, draftFingerprint, planAssistantDecision } from "./ai-editing";
import { defaultEdl } from "./edl";
import type { ManualSource } from "./edl-draft";
import type { QcIssue } from "./qc-types";

const source: ManualSource = {
  assetId: 42, bodyOffset: 3, seconds: 10, version: 1, channel: "lich-su", shots: [], cues: [],
  edl: { ...defaultEdl([], "lich-su"), sfx: [{ type: "drum", at: 2, duration: 1, gain: 1 }] },
};
const issue: QcIssue = { at: 5, until: 6, criterion: "musicSfx", severity: "minor", note: "Trống lấn giọng", suggestion: "Bỏ SFX." };

describe("assistant proposals", () => {
  it("requires evidence explicitly tied to the open export", () => {
    expect(assistantProposals({ source, qc: { sourceAssetId: 41, issues: [issue] }, ops: [] })).toEqual([]);
    expect(assistantProposals({ source, qc: { issues: [issue] }, ops: [] })).toEqual([]);
  });

  it("maps only the unique effect in the exact body interval", () => {
    const proposals = assistantProposals({ source, qc: { sourceAssetId: 42, issues: [
      issue, { ...issue, suggestion: "Giảm tiếng trống" }, { ...issue, at: 2, until: 3 },
    ] }, ops: [] });
    expect(proposals.map((proposal) => proposal.operation)).toEqual([{ type: "removeSfx", index: 0 }, null, null]);
    const ambiguous = { ...source, edl: { ...source.edl, sfx: [...source.edl.sfx, ...source.edl.sfx] } };
    expect(assistantProposals({ source: ambiguous, qc: { sourceAssetId: 42, issues: [issue] }, ops: [] })[0]?.operation).toBeNull();
  });

  it("does not retarget a persisted proposal to an effect moved into the old timestamp", () => {
    const qc = { sourceAssetId: 42, issues: [issue] };
    const ops = [{ type: "removeSfx", index: 0 } as const, { type: "addSfx", event: { type: "horn", at: 2, duration: 1, gain: 1 } } as const];
    expect(assistantProposals({ source, qc, ops })[0]?.operation).toBeNull();
  });

  it("applies once and undoes only the exact draft it created", () => {
    const [proposal] = assistantProposals({ source, qc: { sourceAssetId: 42, issues: [issue] }, ops: [] });
    const applied = planAssistantDecision({ command: "apply", proposal, ops: [], decision: undefined });
    expect(applied).toMatchObject({ ops: [{ type: "removeSfx", index: 0 }], decision: { outcome: "applied" } });
    if ("error" in applied) throw Error(applied.error);
    expect(planAssistantDecision({ command: "apply", proposal, ops: applied.ops, decision: applied.decision })).toHaveProperty("error");
    expect(planAssistantDecision({ command: "undo", proposal, ops: applied.ops, decision: applied.decision })).toEqual({ ops: [], decision: undefined });
    expect(planAssistantDecision({ command: "undo", proposal, ops: [], decision: applied.decision })).toHaveProperty("error");
    expect(draftFingerprint([{ type: "removeSfx", index: 0 }])).not.toEqual(draftFingerprint([{ index: 1, type: "removeSfx" }]));
    expect(draftFingerprint([{ type: "removeSfx", index: 0 }])).toEqual(draftFingerprint([{ index: 0, type: "removeSfx" }]));
  });
});
