import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderVideo } from "./render";
import { isWebArtistGathering } from "./web-artist-context";

const mocks = vi.hoisted(() => ({
  rows: [] as unknown[][],
  gatheringInHistory: null as boolean | null,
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

describe("ngữ cảnh gom ảnh chờ vẽ chỉ bao nhánh chuyện đời của renderVideo (WEB-ARTIST)", () => {
  beforeEach(() => {
    mocks.gatheringInHistory = null;
    mocks.rows = [[{ id: 7, chapterId: 3, meta: {} }], [{ id: 3, seriesId: 2, elderRewriteHeld: false }], [{ id: 2, genre: "Lịch sử" }]];
  });

  it("nhánh lịch sử (buildHistoryVideo) không chạy trong ngữ cảnh gom: ảnh vẽ ngay như công cụ phụ", async () => {
    await renderVideo(7);
    expect(mocks.gatheringInHistory).toBe(false);
  });
});
