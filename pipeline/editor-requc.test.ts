import { expect, it, vi } from "vitest";
import { chapters, videos } from "@/db/schema";
import { requcVideos } from "./requc";
import { publishFromRelease } from "./publish";

const qc = { decision: "publish", sourceAssetId: 17, issues: [], score: 96, editorialFloor: 96, machinePass: true, aiCoverage: 1, machineProblems: [] };
const video = { id: 1, status: "awaiting_approval", qc, chapterId: 1, assets: { "long.mp4": 17 }, meta: { editorApprovalAssetId: 17 } };
const write = vi.hoisted(() => vi.fn());
vi.mock("@/db", () => ({ db: () => ({
  select: () => ({ from: (table: unknown) => ({
    where: async () => table === videos ? [video] : table === chapters ? [{ seriesId: 1, title: "test" }] : [{ channel: "chuyen-doi", autoPublish: true }],
    innerJoin: () => ({ innerJoin: () => ({ where: async () => [{ ...video, autoPublish: true }] }) }),
  }) }),
  update: () => ({ set: write }),
}) }));
vi.mock("@/lib/youtube", () => ({ getYoutubeAuth: async () => ({}) }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/crew/publish-policy", () => ({ publishPolicy: async () => "auto" }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 90 }) }));
vi.mock("./release", () => ({ downloadReleaseAsset: vi.fn() }));
vi.mock("./ffmpeg", () => ({ duration: async () => 1 }));
vi.mock("./crew/revision", () => ({ reviewFinalExport: async () => qc, videoQcFromRevision: (review: typeof qc) => review }));
vi.mock("./render", () => ({ shouldAutoPublish: (input: { decision: string; eligible: boolean }) => input.decision === "publish" && input.eligible }));
vi.mock("./publish", () => ({ publishFromRelease: vi.fn() }));

it("requc with auto policy and series.autoPublish keeps editor export awaiting owner approval", async () => {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  write.mockReturnValue({ where: () => Object.assign(Promise.resolve([]), { returning: async () => [{ id: 1 }] }) });
  try {
    await requcVideos("requc:1");
    expect(publishFromRelease).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ status: "awaiting_approval", qc: expect.objectContaining({ decision: "approval" }) }));
  } finally { vi.unstubAllEnvs(); }
});
