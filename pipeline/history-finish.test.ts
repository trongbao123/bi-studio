import { afterEach, describe, expect, it, vi } from "vitest";
import { buildHistoryVideo } from "./history-script";
import { canonicalThumbnailAssetName } from "./release";

const fixtures = vi.hoisted(() => ({
  set: vi.fn(),
  returning: vi.fn(),
  uploadAsset: vi.fn(),
  metadata: {
    title: "Đề tài", description: "Mô tả", historyFinishPending: true,
    historyCredits: { musicFiles: ["pipeline/music/Rites.mp3"], images: [] },
  },
}));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [{ chapterId: 3, meta: fixtures.metadata }] }) }),
    update: () => ({
      set: (patch: unknown) => {
        fixtures.set(patch);
        return { where: () => ({ returning: fixtures.returning }) };
      },
    }),
  }),
}));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/story/service", () => ({
  getChapter: vi.fn(async () => ({ id: 3, seriesId: 4, title: "Đề tài", outline: "" })),
  getSeries: vi.fn(async () => ({ id: 4, channel: "lich-su" })),
}));
vi.mock("./crew", () => ({
  CrewRecorder: class {
    async start() { return { done: vi.fn(), fail: vi.fn() }; }
  },
  runUrl: vi.fn(),
}));
vi.mock("./history-render", () => ({
  HistoryQcError: Error,
  renderHistoryVideo: vi.fn(),
}));
vi.mock("./render", () => ({ lifeMusicCredit: () => "Ghi công nhạc", thumbnail: vi.fn(async (dir: string) => `${dir}/thumbnail.jpg`) }));
vi.mock("./release", async (load) => ({
  ...await load<typeof import("./release")>(),
  ensureRelease: vi.fn(async () => 1),
  uploadAsset: fixtures.uploadAsset,
}));
vi.mock("./schedule", () => ({ keepOrNextSlot: vi.fn(async () => new Date(0)) }));
vi.mock("./youtube", () => ({ autoPublishEligible: vi.fn(), publishToYoutube: vi.fn() }));

afterEach(() => vi.resetAllMocks());

describe("history thumbnail fencing", () => {
  it("does not use the same file when a second finisher takes over and commits its own thumbnail", async () => {
    const claimedVideo = { chapterId: 3, meta: fixtures.metadata, qc: { decision: "approval" }, publishAt: null };
    fixtures.returning.mockResolvedValueOnce([claimedVideo]).mockResolvedValueOnce([])
      .mockResolvedValueOnce([claimedVideo]).mockResolvedValueOnce([{ id: 1 }]);
    fixtures.uploadAsset.mockResolvedValueOnce(40).mockResolvedValueOnce(41);

    await buildHistoryVideo(1);
    await buildHistoryVideo(1);

    const writes = fixtures.uploadAsset.mock.calls;
    expect(writes).toHaveLength(2);
    expect(writes[0][2]).not.toBe(writes[1][2]);
    expect(writes[0][3]).toMatch(/^history-thumbnail-.*\.jpg$/);
    expect(writes[1][3]).toMatch(/^history-thumbnail-.*\.jpg$/);
    expect(writes[0][3]).not.toBe(writes[1][3]);
    const finalizations = fixtures.set.mock.calls.map(([patch]) => patch).filter((patch) => patch.status === "awaiting_approval");
    expect(finalizations).toHaveLength(2);
    expect(finalizations[1].assets).toBeDefined();
  });

  it("keeps the video invisible to approval when the thumbnail upload returns no asset ID", async () => {
    const claimedVideo = { chapterId: 3, meta: fixtures.metadata, qc: { decision: "approval" }, publishAt: null };
    fixtures.returning.mockResolvedValueOnce([claimedVideo]).mockResolvedValueOnce([{ id: 1 }]);
    fixtures.uploadAsset.mockResolvedValue(undefined);

    await expect(buildHistoryVideo(1)).rejects.toThrow(/thumbnail/);
    expect(fixtures.set.mock.calls.some(([patch]) => patch.status === "awaiting_approval")).toBe(false);
  });

  it("resolves an alias to the winning upload and keeps older video filenames working", () => {
    expect(canonicalThumbnailAssetName({
      "thumbnail.jpg": 41,
      "history-thumbnail-aaaa.jpg": 40,
      "history-thumbnail-bbbb.jpg": 41,
    })).toBe("history-thumbnail-bbbb.jpg");
    expect(canonicalThumbnailAssetName({ "thumbnail.jpg": 7, "history-thumbnail-aaaa.jpg": 40 })).toBe("thumbnail.jpg");
  });
});
