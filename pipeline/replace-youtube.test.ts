import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chapters, series, videos } from "@/db/schema";
import { replaceOnYoutube } from "./replace-youtube";

const mocks = vi.hoisted(() => ({ after: {} as Record<string, unknown>, meta: null as Record<string, unknown> | null, genre: "Tiên hiệp", set: vi.fn() }));
const published = {
  id: 12, chapterId: 5, status: "published", youtubeVideoId: "old-1", youtubeShortId: null, publishAt: new Date("2999-01-01T00:00:00Z"),
  qc: null, assets: { "long.mp4": 17 }, meta: null,
};

vi.mock("@/db", () => ({
  db: () => ({
    select: (columns?: Record<string, unknown>) => ({ from: (table: unknown) => ({ where: async () => {
      if (columns) return [mocks.after];
      if (table === videos) return [{ ...published, meta: mocks.meta }];
      if (table === chapters) return [{ seriesId: 3, title: "t" }];
      if (table === series) return [{ genre: mocks.genre, channel: "main" }];

      return [];
    } }) }),
    update: () => ({ set: (patch: unknown) => {
      mocks.set(patch);

      return { where: async () => [] };
    } }),
  }),
}));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/youtube", () => ({ accessToken: async () => "t", channelOfVideo: async () => "main", getYoutubeAuth: async () => ({ refreshToken: "r" }) }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: async () => false }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: () => true, PUBLICATION_REVIEW_REQUIRED: "review" }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 90 }) }));
vi.mock("@/lib/companion-schedule", () => ({ companionUploads: () => [] }));
vi.mock("./release", () => ({ downloadReleaseAsset: async () => undefined, canonicalThumbnailAssetName: () => "thumbnail.jpg" }));
vi.mock("./youtube", () => ({ publishToYoutube: vi.fn() }));

const logged = () => vi.mocked(console.log).mock.calls.flat().join("\n");

beforeEach(() => {
  mocks.meta = null;
  mocks.genre = "Tiên hiệp";
  mocks.set.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("replace:<videoId>", () => {
  it("đăng lại xong: in id mới", async () => {
    mocks.after = { yt: "new-1", at: published.publishAt, uploadError: null };
    await replaceOnYoutube(12);
    expect(logged()).toContain("đã thay: youtu.be/new-1");
  });

  it.each([
    ["AC-9 [YC-1] tiêu đề chủ kênh đã duyệt không bị tên chương ghi đè", "2026-12-25T00:00:00.000Z", []],
    ["AC-9 [YC-1] ca âm: tiêu đề chưa duyệt vẫn theo tên chương mới nhất", undefined, ["t"]],
  ])("%s", async (_name, ownerCopyApprovedAt, writtenTitles) => {
    mocks.after = { yt: "new-1", at: published.publishAt, uploadError: null };
    mocks.genre = "Chuyện đời";
    mocks.meta = { title: "Tiêu đề duyệt", ownerCopyApprovedAt };

    await replaceOnYoutube(12);

    const titles = mocks.set.mock.calls.map(([patch]) => patch.meta?.title).filter(Boolean);
    expect(titles).toEqual(writtenTitles);
  });

  it("cần đối soát: ném lỗi, không in youtu.be/null", async () => {
    mocks.after = { yt: null, at: null, uploadError: "CẦN ĐỐI SOÁT YOUTUBE: x" };
    await expect(replaceOnYoutube(12)).rejects.toThrow("reconcile:12:");
    expect(logged()).not.toContain("đã thay");
  });

  it("đăng lại không xong vì lỗi khác: ném lỗi kèm lý do", async () => {
    mocks.after = { yt: null, at: null, uploadError: "YouTube từ chối upload: 403" };
    await expect(replaceOnYoutube(12)).rejects.toThrow("403");
    expect(logged()).not.toContain("đã thay");
  });
});
