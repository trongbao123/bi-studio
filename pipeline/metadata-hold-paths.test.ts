import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chapters, videos } from "@/db/schema";
import { runOwnerReturn } from "./manual-render";
import { publishFromRelease } from "./publish";
import { remasterVideo } from "./remaster";
import { requcVideos } from "./requc";
import { autoPublishEligible, publishToYoutube } from "./youtube";

const fixture = vi.hoisted(() => ({
  video: {} as Record<string, unknown>,
  write: vi.fn(),
}));
const qc = { decision: "publish", sourceAssetId: 17, issues: [], score: 96, editorialFloor: 96, machinePass: true, aiCoverage: 1, machineProblems: [] };

vi.mock("@/db", () => {
  const rowsOf = (table: unknown) => {
    if (table === videos) return [fixture.video];
    if (table === chapters) return [{ seriesId: 1, title: "test" }];

    return [{ channel: "chuyen-doi", autoPublish: true }];
  };
  const select = () => ({ from: (table: unknown) => ({
    where: () => Object.assign(Promise.resolve(rowsOf(table)), { for: async () => rowsOf(table) }),
    innerJoin: () => ({ innerJoin: () => ({ where: async () => [{ ...fixture.video, autoPublish: true, episodeChapters: 0, channel: "chuyen-doi", ytId: null }] }) }),
  }) });
  const update = () => ({ set: fixture.write });

  return { db: () => ({ select, update }) };
});
vi.mock("@/db/transaction", async () => {
  const { db } = await import("@/db");

  return { withReservedTransaction: (work: (tx: unknown) => unknown) => work(db()) };
});
vi.mock("@/lib/youtube", () => ({ getYoutubeAuth: async () => ({}) }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/crew/publish-policy", () => ({ publishPolicy: async () => "auto" }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 90 }) }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: () => true, PUBLICATION_REVIEW_REQUIRED: "review" }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: async () => false, hasLifeElderVideoPublicationHold: async () => false }));
vi.mock("@/lib/crew/edl-draft", () => ({
  draftSchema: {}, saveManualSource: async () => undefined,
  loadManualEditorVideo: async () => ({ title: "t", assets: {}, source: { assetId: 17, channel: "chuyen-doi", seconds: 1, bundle: { parts: [] }, shots: [], cues: [] } }),
}));
vi.mock("./release", () => ({ downloadReleaseAsset: vi.fn(), ensureRelease: async () => 1, uploadAsset: async () => 18, canonicalLongAssetName: () => "long.mp4" }));
vi.mock("./ffmpeg", () => ({ duration: async () => 1, ffmpeg: vi.fn() }));
vi.mock("./audio-limits", () => ({ exportPeakGuard: () => "alimiter" }));
vi.mock("./crew/revision", () => ({ reviewFinalExport: async () => qc, videoQcFromRevision: () => qc }));
vi.mock("./manual-life-render", () => ({ renderManualLife: async () => ({ kind: "chuyen-doi", revision: { file: "a.mp4", decision: "publish", issues: [], machineProblems: [], score: 96 }, edl: { music: [] }, snapshot: { manifest: {} }, changedCount: 1 }) }));
vi.mock("./manual-life-input", () => ({ snapshotLifeInput: async () => undefined }));
vi.mock("./storyboard", () => ({ buildManualStoryboard: async () => undefined }));
vi.mock("./render", () => ({ lifeMusicCredit: () => "", shouldAutoPublish: (input: { decision: string; eligible: boolean }) => input.decision === "publish" && input.eligible }));
vi.mock("./publish", () => ({ publishFromRelease: vi.fn() }));
vi.mock("./progress", () => ({ Tracker: class { start() { throw new Error("upload started"); } } }));

const heldMeta = { title: "Tiêu đề", description: "Mô tả", metadataIssues: ["tags: thiếu"] };
const written = () => fixture.write.mock.calls.map(([patch]) => patch);

beforeEach(() => {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.mocked(publishFromRelease).mockClear();
  fixture.write.mockReset();
  fixture.write.mockReturnValue({ where: () => Object.assign(Promise.resolve([]), { returning: async () => [{ id: 1 }] }) });
  fixture.video = { id: 1, status: "held", uploadStatus: "none", qc, chapterId: 1, youtubeVideoId: null, assets: { "long.mp4": 17 }, meta: heldMeta };
});
afterEach(() => vi.unstubAllEnvs());

describe("META-GATE-HOLD mọi đường máy giữ video metadata chưa đạt", () => {
  it("AC-7 không đủ điều kiện tự đăng", async () => {
    await expect(autoPublishEligible(1)).resolves.toBe(false);
  });

  it("AC-7 uploader nhả chỗ giữ khi không phải lệnh Đăng của chủ kênh", async () => {
    fixture.video.uploadStatus = "uploading";

    await publishToYoutube(1, { long: "a.mp4", longAssetId: 17 });

    expect(written()).toEqual([{ uploadStatus: "none", uploadError: expect.stringContaining("Metadata chưa đạt") }]);
  });

  it("AC-6 remaster tiếng vẫn held kèm lý do", async () => {
    await remasterVideo(1);

    expect(written()).toContainEqual(expect.objectContaining({ status: "held", error: expect.stringContaining("Metadata chưa đạt") }));
  });

  it("AC-6 chấm QC lại vẫn held kèm lý do, không đăng", async () => {
    await requcVideos("requc:1");

    expect(written()).toContainEqual(expect.objectContaining({ status: "held", error: expect.stringContaining("Metadata chưa đạt") }));
    expect(publishFromRelease).not.toHaveBeenCalled();
  });

  it("AC-6 bản sửa sau khi chủ kênh trả lại vẫn held kèm lý do, không đăng", async () => {
    fixture.video = { ...fixture.video, status: "queued", meta: { ...heldMeta, qcReturn: { note: "đổi ảnh", sourceAssetId: 17 } } };

    await runOwnerReturn(1);

    expect(written()).toContainEqual(expect.objectContaining({ status: "held", error: expect.stringContaining("Metadata chưa đạt") }));
    expect(publishFromRelease).not.toHaveBeenCalled();
  });
});
