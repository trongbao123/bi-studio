import { companionPublishAt } from "@/lib/companion-schedule";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { companionBatchStatus, publishCompanionShort, queueCompanion, resumableCompanion } from "./companion-short";
import { ShortReviewHeld } from "./short-publication";

const mock = vi.hoisted(() => ({
  channel: vi.fn(), reel: vi.fn(), update: vi.fn(), thresholds: vi.fn(), download: vi.fn(), plan: vi.fn(), render: vi.fn(), asset: vi.fn(), review: vi.fn(), upload: vi.fn(),
}));
vi.mock("@/db", () => ({ db: () => ({ update: mock.update }) }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: mock.thresholds }));
vi.mock("@/lib/youtube", () => ({ channelOfVideo: mock.channel, getYoutubeAuth: async () => ({ refreshToken: "test" }),
  accessToken: async () => "bearer", noAngle: (s: string) => s, cleanTags: () => [] }));
vi.mock("@/lib/facebook", () => ({ pageAccessToken: async () => ({ pageId: "history-page", token: "test" }), publishReelAs: mock.reel }));
vi.mock("./ffmpeg", () => ({ duration: async () => 30 }));
vi.mock("./release", () => ({ downloadReleaseAsset: mock.download, uploadAsset: mock.asset, ensureRelease: async () => 17 }));
vi.mock("./companion-export", () => ({ planCompanionHighlights: mock.plan, renderCompanionHighlight: mock.render,
  companionMetadata: (title: string, id: string) => ({ title, description: id }) }));
vi.mock("./short-publication", () => ({ publishReviewedShort: mock.review, ShortReviewHeld: class extends Error {} }));
vi.mock("./youtube", () => ({ uploadVideo: mock.upload, YoutubeUploadNotStarted: class extends Error {} }));

const parent = { ...queueCompanion(123, "parent"), claim: "lease" };
const video = {
  id: 10000, meta: { title: "Quang Trung", tags: [], description: "", companionShort: parent },
  qc: { decision: "publish", sourceAssetId: 123, aiCoverage: 1, editorialFloor: 95, score: 95, machinePass: true, issues: [] },
};
function claimed(row: unknown) {
  mock.update.mockImplementationOnce(() => ({ set: () => ({ where: () => ({ returning: async () => [row] }) }) }));
}
const highlights = Array.from({ length: 3 }, (_, i) => ({
  start: i * 60, end: i * 60 + 30, title: `Cảnh ${i + 1}`, cues: [{ start: i * 60, end: i * 60 + 30, text: "Lời thoại" }],
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.channel.mockResolvedValue("lich-su");
  mock.reel.mockResolvedValue({ videoId: "fb1" });
  mock.update.mockImplementation(() => ({ set: () => ({ where: () => ({ returning: async () => [{ id: 10000 }] }) }) }));
  mock.thresholds.mockResolvedValue({ pass: 90 });
  mock.plan.mockResolvedValue(highlights);
  mock.render.mockResolvedValue("rendered-short");
  mock.asset.mockResolvedValueOnce(401).mockResolvedValueOnce(402).mockResolvedValueOnce(403);
  mock.download.mockResolvedValue(undefined);
  mock.review.mockImplementation(async ({ upload }) => upload("reviewed-bytes"));
  mock.upload.mockResolvedValueOnce("yt1").mockResolvedValueOnce("yt2").mockResolvedValueOnce("yt3");
});

describe("Shorts đi cùng video dài", () => {
  it("chỉ tải bản dài một lần, QC và lên lịch riêng từng trích đoạn", async () => {
    claimed(structuredClone(video));
    const result = await publishCompanionShort(10000);
    expect(result.youtubeIds).toEqual(["yt1", "yt2", "yt3"]);
    expect(mock.download.mock.calls.map(([id]) => id)).toEqual([123, 401, 402, 403]);
    expect(mock.reel).toHaveBeenCalledTimes(3);
    expect(mock.review.mock.calls.map(([r]) => [r.companion.index, r.assetId])).toEqual([[0, 401], [1, 402], [2, 403]]);
    expect(mock.upload.mock.calls.every(([, u]) => u.file === "reviewed-bytes" && u.description === "parent")).toBe(true);
    const dates = mock.upload.mock.calls.map(([, u]) => u.publishAt.getTime());
    expect(dates[1] - dates[0]).toBeGreaterThanOrEqual(86_400_000);
    expect(dates[2] - dates[1]).toBeGreaterThanOrEqual(86_400_000);
  });

  it("không đăng Reel cho kênh chuyện đời", async () => {
    mock.channel.mockResolvedValue("chuyen-doi");
    claimed(structuredClone(video));
    await publishCompanionShort(10000);
    expect(mock.reel).not.toHaveBeenCalled();
  });

  it("không gọi renderer hoặc AI khi QC thuộc bản dài khác", async () => {
    claimed({ ...structuredClone(video), qc: { ...video.qc, sourceAssetId: 99 } });
    await expect(publishCompanionShort(10000)).rejects.toThrow();
    expect(mock.download).not.toHaveBeenCalled();
    expect(mock.plan).not.toHaveBeenCalled();
  });

  describe("video dài cũ đã công khai (legacyPublic)", () => {
    const legacy = (overrides: Record<string, unknown>) => ({
      ...structuredClone(video), qc: null, youtubeVideoId: "parent",
      meta: { ...video.meta, yt: { thumb: null, privacy: "public" }, companionShort: { ...parent, legacyPublic: true } },
      ...overrides,
    });

    it("bỏ cổng QC bản dài nhưng Short vẫn đi QC riêng và ghi giờ hẹn đăng", async () => {
      claimed(legacy({}));
      const result = await publishCompanionShort(10000);
      expect(result.youtubeIds).toEqual(["yt1", "yt2", "yt3"]);
      expect(mock.thresholds).not.toHaveBeenCalled();
      expect(mock.review).toHaveBeenCalledTimes(3);
    });

    it("chưa công khai trên YouTube thì vẫn bị cổng QC chặn", async () => {
      claimed(legacy({ meta: { ...video.meta, yt: { thumb: null, privacy: "private" }, companionShort: { ...parent, legacyPublic: true } } }));
      await expect(publishCompanionShort(10000)).rejects.toThrow();
      expect(mock.plan).not.toHaveBeenCalled();
    });

    it("video mới không có QC vẫn bị chặn dù đã công khai", async () => {
      claimed(legacy({ meta: { ...video.meta, yt: { thumb: null, privacy: "public" }, companionShort: parent } }));
      await expect(publishCompanionShort(10000)).rejects.toThrow();
      expect(mock.plan).not.toHaveBeenCalled();
    });
  });

  it("giữ riêng clip bị QC loại, vẫn có thể lên lịch clip đạt", async () => {
    claimed(structuredClone(video));
    mock.review.mockRejectedValueOnce(new ShortReviewHeld("Thiếu phụ đề"));
    const result = await publishCompanionShort(10000);
    expect(result.youtubeIds).toHaveLength(2);
    expect(mock.reel).toHaveBeenCalledTimes(2);
    expect(result.warning).toContain("Thiếu phụ đề");
  });

  it("resume chỉ xử lý phần còn nợ, không đăng lại clip đang chờ đối chiếu", async () => {
    const clips = highlights.map((h, i) => ({ ...h, assetId: i + 1, status: ["published", "uploading", "queued"][i], youtubeId: i === 0 ? "published" : undefined }));
    claimed({ ...video, meta: { ...video.meta, companionShort: { ...parent, clips } } });
    await publishCompanionShort(10000);
    expect(mock.plan).not.toHaveBeenCalled();
    expect(mock.download).not.toHaveBeenCalled();
    expect(mock.review).toHaveBeenCalledTimes(1);
    expect(mock.review.mock.calls[0][0].companion.index).toBe(2);
  });

  it("cron chỉ tự đăng tiếp Short của series còn bật tự đăng", () => {
    const query = new PgDialect().sqlToQuery(resumableCompanion).sql;
    expect(query).toContain('"auto_publish"');
  });

  it("lịch từng clip đi sau bản dài và trạng thái lô tính từ từng lượt đăng", () => {
    const now = new Date("2026-12-04T00:00:00Z");
    expect(companionPublishAt(new Date("2026-12-06T00:00:00Z"), 2, now).toISOString()).toBe("2026-12-08T02:00:00.000Z");
    expect(companionBatchStatus([{ ...highlights[0], status: "held" }])).toBe("held");
    expect(companionBatchStatus([{ ...highlights[0], status: "uploading" }])).toBe("reconcile");
  });
});
