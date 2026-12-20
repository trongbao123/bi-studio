import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ clear: vi.fn() }));

vi.mock("@/lib/web-artist/queue", () => ({ clearWebArtistQueue: mocks.clear, listDoneWebImages: vi.fn(), registerWebImages: vi.fn(), webArtistQueueState: vi.fn() }));
vi.mock("./images", () => ({ imageRouting: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({}) }));
vi.mock("@/lib/notify", () => ({ notify: vi.fn(), WEB_URL: "https://studio.example" }));

import { releaseWebArtistQueueAfterRender } from "./web-artist";

describe("dọn hàng vẽ khi lượt render kết thúc (không để web_artist:* nằm mãi)", () => {
  beforeEach(() => mocks.clear.mockReset().mockResolvedValue(undefined));

  it("video failed → xoá hàng vẽ và khoá dispatch", async () => {
    await releaseWebArtistQueueAfterRender(7, "failed");
    expect(mocks.clear).toHaveBeenCalledWith(7);
  });

  it("video quay lại hàng đợi (hết lượt, chờ lượt sau) → giữ ảnh đã vẽ", async () => {
    await releaseWebArtistQueueAfterRender(7, "queued");
    expect(mocks.clear).not.toHaveBeenCalled();
  });
});
