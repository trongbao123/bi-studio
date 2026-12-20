import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderVideo } from "./render";
import { isWebArtistGathering } from "./web-artist-context";

const mocks = vi.hoisted(() => ({
  rows: [] as unknown[][],
  gatheringInHistory: null as boolean | null,
  gatheringInLife: null as boolean | null,
  gatheringInOwnerReturn: null as boolean | null,
}));

vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: vi.fn().mockResolvedValue(false), waitForStudioAi: vi.fn() }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({ where: () => Promise.resolve(mocks.rows.shift() ?? []) }),
    }),
  }),
}));
vi.mock("./history-script", () => ({
  buildHistoryVideo: async () => {
    mocks.gatheringInHistory = isWebArtistGathering();
  },
}));

vi.mock("./life-budget", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./life-budget")>()),
  shouldDeferLifeClaim: () => {
    mocks.gatheringInLife = isWebArtistGathering();

    return true;
  },
}));
vi.mock("./manual-render", () => ({
  runOwnerReturn: async () => {
    mocks.gatheringInOwnerReturn = isWebArtistGathering();

    return true;
  },
}));

describe("ngữ cảnh gom ảnh chờ vẽ chỉ bao nhánh chuyện đời của renderVideo (WEB-ARTIST)", () => {
  beforeEach(() => {
    mocks.gatheringInHistory = null;
    mocks.gatheringInLife = null;
    mocks.gatheringInOwnerReturn = null;
    mocks.rows = [[{ id: 7, chapterId: 3, meta: {} }], [{ id: 3, seriesId: 2, content: "", elderRewriteHeld: false }], [{ id: 2, genre: "Lịch sử" }]];
  });

  it("nhánh lịch sử (buildHistoryVideo) không chạy trong ngữ cảnh gom: ảnh vẽ ngay như công cụ phụ", async () => {
    await renderVideo(7);
    expect(mocks.gatheringInHistory).toBe(false);
  });

  it("nhánh truyện đời (renderLifeVideo) chạy TRONG ngữ cảnh gom: chỉ nơi đó hứng sentinel chờ vẽ", async () => {
    mocks.rows = [[{ id: 7, chapterId: 3, meta: {} }], [{ id: 3, seriesId: 2, content: "", elderRewriteHeld: false }], [{ id: 2, genre: "Chuyện đời" }]];
    await renderVideo(7);
    expect(mocks.gatheringInLife).toBe(true);
  });

  it("nhánh trả về của chủ kênh (runOwnerReturn) chạy ngoài ngữ cảnh gom: ảnh vẽ ngay", async () => {
    mocks.rows = [[{ id: 7, chapterId: 3, meta: { qcReturn: { note: "đổi ảnh", sourceAssetId: 9 } } }], [{ id: 3, seriesId: 2, content: "", elderRewriteHeld: false }], [{ id: 2, genre: "Chuyện đời" }]];
    await renderVideo(7);
    expect(mocks.gatheringInOwnerReturn).toBe(false);
    expect(mocks.gatheringInLife).toBeNull();
  });
});
