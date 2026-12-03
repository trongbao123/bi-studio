import { describe, expect, it } from "vitest";
import type { VideoQc } from "@/db/schema";
import { passesPublicationReview } from "./publish-evidence";

const evidence: VideoQc = {
  decision: "publish", machinePass: true, editorialFloor: 94, score: 94, aiCoverage: 1, sourceAssetId: 71,
  rounds: 1, issues: [], byCriterion: { visualMatch: 94, pacing: 94, characterConsistency: null,
    voice: 94, musicSfx: 94, retentionRisk: 94, subtitles: 94, technical: 94 },
};

describe("publication evidence for the selected release asset", () => {
  const request = { qc: evidence, assetId: 71, passScore: 90, humanApproval: false };
  it("requires a passing decision for the exact reviewed export", () => {
    expect(passesPublicationReview(request)).toBe(true);
    expect(passesPublicationReview({ ...request, assetId: 72 })).toBe(false);
    expect(passesPublicationReview({ ...request, qc: null })).toBe(false);
  });
  it.each([
    { editorialFloor: 89 }, { editorialFloor: undefined }, { score: null }, { score: 89 }, { score: NaN }, { aiCoverage: 0.9 }, { machinePass: undefined },
    { machinePass: false }, { decision: "held" }, { decision: "reject" }, { sourceAssetId: undefined },
    { issues: [{ severity: "major" }] },
  ])("blocks insufficient evidence on manual and automatic paths %o", (patch) => {
    const qc = { ...evidence, ...patch } as VideoQc;
    for (const humanApproval of [false, true]) {
      expect(passesPublicationReview({ ...request, qc, humanApproval })).toBe(false);
    }
  });
  it("allows the owner to sign off a qualified export waiting for approval", () => {
    const qc: VideoQc = { ...evidence, decision: "approval" };
    expect(passesPublicationReview({ ...request, qc })).toBe(false);
    expect(passesPublicationReview({ ...request, qc, humanApproval: true })).toBe(true);
  });
});
