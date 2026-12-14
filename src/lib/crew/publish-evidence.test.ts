import { describe, expect, it } from "vitest";
import type { VideoQc } from "@/db/schema";
import { canOwnerOverride, passesPublicationReview } from "./publish-evidence";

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

  describe("QC AI thiếu vì hạ tầng (decision approval, aiCoverage < 1)", () => {
    const unreviewed: VideoQc = { ...evidence, decision: "approval", score: null, editorialFloor: undefined, aiCoverage: 0 };

    it("chỉ đăng được khi chủ kênh duyệt; đường tự động vẫn bị chặn", () => {
      expect(passesPublicationReview({ ...request, qc: unreviewed, humanApproval: true })).toBe(true);
      expect(passesPublicationReview({ ...request, qc: unreviewed, humanApproval: false })).toBe(false);
      expect(passesPublicationReview({ ...request, qc: unreviewed })).toBe(false);
    });

    it("vẫn đòi QC máy đạt, đúng bản xuất, không lỗi nghiêm trọng, điểm phần đã chấm ≥ ngưỡng", () => {
      for (const patch of [{ machinePass: false }, { sourceAssetId: 72 }, { issues: [{ severity: "major" }] }, { score: 70, aiCoverage: 0.5 }]) {
        const qc = { ...unreviewed, ...patch } as VideoQc;
        expect(passesPublicationReview({ ...request, qc, humanApproval: true })).toBe(false);
      }
      expect(passesPublicationReview({ ...request, qc: { ...unreviewed, score: 95, aiCoverage: 0.5 }, humanApproval: true })).toBe(true);
    });

    it("decision khác approval (held/publish) thiếu coverage vẫn bị chặn", () => {
      for (const decision of ["held", "publish", "reject"] as const) {
        expect(passesPublicationReview({ ...request, qc: { ...unreviewed, decision }, humanApproval: true })).toBe(false);
      }
    });
  });

  describe("AI chưa chấm vì HẾT QUOTA (aiUnavailable: quota) — chủ kênh duyệt thay", () => {
    const quota: VideoQc = { ...evidence, decision: "approval", score: null, editorialFloor: undefined, aiCoverage: 0, aiUnavailable: "quota", rounds: 0 };

    it("approval chỉ đăng được khi chủ kênh duyệt; không tự đăng", () => {
      expect(passesPublicationReview({ ...request, qc: quota, humanApproval: true })).toBe(true);
      expect(passesPublicationReview({ ...request, qc: quota, humanApproval: false })).toBe(false);
      expect(passesPublicationReview({ ...request, qc: quota })).toBe(false);
    });

    it("sau khi duyệt (decision publish, giữ cờ quota) đường đăng không cần humanApproval", () => {
      expect(passesPublicationReview({ ...request, qc: { ...quota, decision: "publish" } })).toBe(true);
    });

    it.each([
      { machinePass: false }, { machinePass: undefined }, { sourceAssetId: 72 }, { issues: [{ severity: "major" }] },
      { score: 70, aiCoverage: 0.5 }, { decision: "held" }, { decision: "revise" },
    ])("không nới luật khi %o", (patch) => {
      const qc = { ...quota, ...patch } as VideoQc;
      for (const humanApproval of [false, true]) expect(passesPublicationReview({ ...request, qc, humanApproval })).toBe(false);
    });
  });

  it("hết ngân sách CPU chỉ cho đăng sau khi chủ kênh duyệt bản xuất", () => {
    const partial: VideoQc = { ...evidence, decision: "approval", engine: "cpu", cpuBudgetExhausted: true, aiCoverage: 0.5 };
    expect(passesPublicationReview({ ...request, qc: partial })).toBe(false);
    expect(passesPublicationReview({ ...request, qc: partial, humanApproval: true })).toBe(true);
    expect(passesPublicationReview({ ...request, qc: { ...partial, decision: "publish" } })).toBe(true);
  });

  describe.each(["kaggle", "cpu", "disabled"] as const)("Chủ kênh duyệt tay khi aiUnavailable=%s", (aiUnavailable) => {
    const kaggle: VideoQc = { ...evidence, decision: "approval", score: null, editorialFloor: undefined, aiCoverage: 0, aiUnavailable, rounds: 0 };

    it("approval chỉ đăng được khi chủ kênh duyệt; sau duyệt giữ cờ vẫn đăng được; không tự đăng", () => {
      expect(passesPublicationReview({ ...request, qc: kaggle, humanApproval: true })).toBe(true);
      expect(passesPublicationReview({ ...request, qc: kaggle, humanApproval: false })).toBe(false);
      expect(passesPublicationReview({ ...request, qc: kaggle })).toBe(false);
      expect(passesPublicationReview({ ...request, qc: { ...kaggle, decision: "publish" } })).toBe(true);
    });

    it.each([{ machinePass: false }, { issues: [{ severity: "major" }] }, { decision: "held" }, { score: 70, aiCoverage: 0.5 }])("không nới luật khi %o", (patch) => {
      const qc = { ...kaggle, ...patch } as VideoQc;
      for (const humanApproval of [false, true]) expect(passesPublicationReview({ ...request, qc, humanApproval })).toBe(false);
    });
  });
});

describe("chủ kênh duyệt đè video QC giữ lại (ownerOverride)", () => {
  const held: VideoQc = { ...evidence, decision: "held", score: 89.9, editorialFloor: 58, issues: [{ severity: "major" } as VideoQc["issues"][number]] };

  it("được duyệt đè khi file đúng bản QC đã xem và QC máy (kỹ thuật) đạt", () => {
    expect(canOwnerOverride({ qc: held, assetId: 71 })).toBe(true);
    expect(canOwnerOverride({ qc: { ...held, decision: "approval" }, assetId: 71 })).toBe(true);
  });

  it("không đè được khi file hỏng kỹ thuật, khác bản đã chấm hoặc chưa có QC", () => {
    expect(canOwnerOverride({ qc: { ...held, machinePass: false }, assetId: 71 })).toBe(false);
    expect(canOwnerOverride({ qc: held, assetId: 72 })).toBe(false);
    expect(canOwnerOverride({ qc: null, assetId: 71 })).toBe(false);
  });

  it("sau khi duyệt đè (decision publish + ownerOverride) đường đăng tự động cho qua đúng bản đó", () => {
    const approved: VideoQc = { ...held, decision: "publish", ownerOverride: true };
    expect(passesPublicationReview({ qc: approved, assetId: 71, passScore: 90 })).toBe(true);
    expect(passesPublicationReview({ qc: approved, assetId: 72, passScore: 90 })).toBe(false);
    expect(passesPublicationReview({ qc: { ...approved, machinePass: false }, assetId: 71, passScore: 90 })).toBe(false);
    expect(passesPublicationReview({ qc: { ...approved, ownerOverride: undefined }, assetId: 71, passScore: 90 })).toBe(false);
  });
});
