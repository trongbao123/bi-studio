import { describe, expect, it } from "vitest";
import { parseRequcArg, requcOutcome, requcSkipReason, type RequcCandidate, type RequcReview } from "./requc-plan";

const SOURCE_ASSET = 777;

const candidate = (patch: Partial<RequcCandidate> = {}): RequcCandidate => ({
  status: "awaiting_approval",
  youtubeVideoId: null,
  assets: { "long.mp4": SOURCE_ASSET },
  qc: { sourceAssetId: SOURCE_ASSET },
  ...patch,
});

const review = (patch: Partial<RequcReview> = {}): RequcReview => ({
  decision: "publish", score: 92, issues: [], machineProblems: [], aiCoverage: 1, ...patch,
});

describe("parseRequcArg", () => {
  it("nhận một id", () => {
    expect(parseRequcArg("requc:18")).toEqual([18]);
  });

  it.each([["requc:18+13+8"], ["requc:18,13,8"]])("tách danh sách %s (+ vì khoá cache Actions cấm dấu phẩy)", (arg) => {
    expect(parseRequcArg(arg)).toEqual(arg.includes("+") ? [18, 13, 8] : [18, 13, 8]);
  });

  it("bỏ id trùng, giữ thứ tự", () => {
    expect(parseRequcArg("requc:18+13+18")).toEqual([18, 13]);
  });

  it.each(["requc:", "requc:abc", "requc:0", "requc:-3", "requc:1.5", "requc:18+x", "requc:18++13"])("từ chối %s", (arg) => {
    expect(() => parseRequcArg(arg)).toThrow(/requc/);
  });
});

describe("requcSkipReason", () => {
  it.each(["awaiting_approval", "held"] as const)("nhận video %s chưa đăng có bản xuất đúng asset QC", (status) => {
    expect(requcSkipReason(candidate({ status }))).toBeNull();
  });

  it.each(["ready", "published", "queued", "rendering", "failed"] as const)("bỏ qua status %s", (status) => {
    expect(requcSkipReason(candidate({ status }))).toMatch(/status/);
  });

  it("bỏ qua video đã có trên YouTube", () => {
    expect(requcSkipReason(candidate({ youtubeVideoId: "abc123" }))).toMatch(/YouTube/);
  });

  it("bỏ qua khi chưa có long.mp4", () => {
    expect(requcSkipReason(candidate({ assets: {} }))).toMatch(/long\.mp4/);
  });

  it("bỏ qua khi chưa có QC", () => {
    expect(requcSkipReason(candidate({ qc: null }))).toMatch(/QC/);
  });

  it("bỏ qua khi long.mp4 đã đổi sang bản khác bản QC từng chấm", () => {
    expect(requcSkipReason(candidate({ assets: { "long.mp4": 999 } }))).toMatch(/asset/);
  });
});

describe("requcOutcome", () => {
  it("QC đạt (publish) → ready và cho đi tiếp đường tự đăng", () => {
    expect(requcOutcome(review())).toEqual({ kind: "apply", status: "ready", decision: "publish", problems: [] });
  });

  it("chính sách cần chủ kênh duyệt (approval) → awaiting_approval kèm tóm tắt lỗi", () => {
    const outcome = requcOutcome(review({ decision: "approval", score: 80 }));
    expect(outcome).toMatchObject({ kind: "apply", status: "awaiting_approval", decision: "approval" });
    expect(outcome.kind === "apply" && outcome.problems[0]).toContain("QC: approval");
  });

  it.each(["held", "reject"] as const)("quyết định %s → held", (decision) => {
    expect(requcOutcome(review({ decision }))).toMatchObject({ kind: "apply", status: "held" });
  });

  it.each(["quota", "cpu", "kaggle", "infrastructure", "disabled"] as const)("QC AI vẫn không chạy được (%s) → giữ nguyên video", (aiUnavailable) => {
    expect(requcOutcome(review({ decision: "approval", score: null, aiUnavailable, aiCoverage: 0 }))).toMatchObject({ kind: "keep", reason: expect.stringContaining(aiUnavailable) });
  });

  it("QC lỗi giữa chừng (errorReason) → giữ nguyên video và in lỗi", () => {
    expect(requcOutcome(review({ decision: "held", errorReason: "kaggle chết" }))).toEqual({ kind: "keep", reason: "kaggle chết" });
  });

  it("không chấm được điểm → giữ nguyên video", () => {
    expect(requcOutcome(review({ decision: "approval", score: null }))).toMatchObject({ kind: "keep" });
  });
});
