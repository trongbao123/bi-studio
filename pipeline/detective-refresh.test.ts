import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  snippet: vi.fn(), thumbnail: vi.fn(), download: vi.fn(),
}));

vi.mock("@/db", () => ({
  db: () => {
    const query = { from: () => query, innerJoin: () => query, where: async () => (mocks.row ? [mocks.row] : []) };

    return { select: () => query };
  },
}));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/youtube", () => ({
  accessToken: vi.fn(async () => "token"),
  getYoutubeAuth: vi.fn(async () => ({ refreshToken: "refresh" })),
  updateYoutubeSnippet: mocks.snippet,
}));
vi.mock("./release", () => ({ downloadReleaseAsset: mocks.download }));
vi.mock("./youtube", () => ({ setThumbnail: mocks.thumbnail }));

import { refreshDetectivePublication } from "./detective-refresh";

const META = { title: "Dải Băng Lốm Đốm", description: "Mô tả", tags: ["sherlock holmes"] };
const PUBLISHED = { channel: "trinh-tham", genre: "Trinh thám", youtubeVideoId: "yt1", meta: META, assets: { "thumbnail.jpg": 22 } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.row = { ...PUBLISHED };
});

describe("AC-6 cập nhật chữ và bìa video trinh thám đã đăng", () => {
  it("đẩy đúng chữ đang lưu và ảnh bìa đang lưu lên YouTube", async () => {
    await refreshDetectivePublication(7);

    expect(mocks.snippet).toHaveBeenCalledWith("yt1", META);
    expect(mocks.download).toHaveBeenCalledWith(22, expect.stringContaining("thumbnail.jpg"));
    expect(mocks.thumbnail).toHaveBeenCalledWith("token", "yt1", expect.stringContaining("thumbnail.jpg"));
  });

  it.each([
    ["kênh khác", { channel: "chuyen-doi", genre: "Chuyện đời" }],
    ["chưa lên YouTube", { youtubeVideoId: null }],
    ["thiếu ảnh bìa", { assets: {} }],
  ])("%s thì báo lỗi, không gọi YouTube", async (_name, patch) => {
    mocks.row = { ...PUBLISHED, ...patch };

    await expect(refreshDetectivePublication(7)).rejects.toThrow("#7");
    expect(mocks.snippet).not.toHaveBeenCalled();
    expect(mocks.thumbnail).not.toHaveBeenCalled();
  });

  it("không tải được ảnh bìa thì chưa đổi chữ trên YouTube", async () => {
    mocks.download.mockRejectedValueOnce(new Error("mất mạng"));

    await expect(refreshDetectivePublication(7)).rejects.toThrow("mất mạng");
    expect(mocks.snippet).not.toHaveBeenCalled();
  });
});
