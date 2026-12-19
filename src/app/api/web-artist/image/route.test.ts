import { afterEach, describe, expect, it, vi } from "vitest";
import { WEB_IMAGE_MAX_BYTES } from "@/lib/web-artist/constants/web-artist.constant";
import { WebArtistInputError } from "@/lib/web-artist/web-artist-input-error";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ complete: vi.fn() }));

vi.mock("@/lib/web-artist/queue", async (original) => ({ ...(await original<typeof import("@/lib/web-artist/queue")>()), completeWebImage: mocks.complete }));

afterEach(() => vi.resetAllMocks());

/** Request upload ảnh giả của extension. */
function imageRequest(options: { query?: string; type?: string; size?: number; length?: string }): Request {
  const query = options.query ?? "videoId=7&file=long-img-3.jpg";
  const body = Buffer.alloc(options.size ?? 20_000);
  const headers: Record<string, string> = { "Content-Type": options.type ?? "image/jpeg" };
  if (options.length) {
    headers["Content-Length"] = options.length;
  }

  return new Request(`http://localhost/api/web-artist/image?${query}`, { method: "POST", body, headers });
}

describe("POST /api/web-artist/image (AC-4)", () => {
  it("ảnh hợp lệ → 200 kèm tiến độ, gọi completeWebImage đúng tham số", async () => {
    mocks.complete.mockResolvedValue({ done: 1, total: 2, dispatched: false });
    const response = await POST(imageRequest({}));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, done: 1, total: 2, dispatched: false });
    expect(mocks.complete).toHaveBeenCalledWith(expect.objectContaining({ videoId: 7, file: "long-img-3.jpg", contentType: "image/jpeg" }));
  });

  it("file có thư mục được mã hoá URL vẫn nhận đúng", async () => {
    mocks.complete.mockResolvedValue({ done: 1, total: 1, dispatched: true });
    await POST(imageRequest({ query: `videoId=7&file=${encodeURIComponent("short/short-img-0.jpg")}` }));
    expect(mocks.complete).toHaveBeenCalledWith(expect.objectContaining({ file: "short/short-img-0.jpg" }));
  });

  it("tham số sai hoặc file không an toàn → 400, không gọi queue", async () => {
    expect((await POST(imageRequest({ query: "videoId=abc&file=a.jpg" }))).status).toBe(400);
    expect((await POST(imageRequest({ query: "file=a.jpg" }))).status).toBe(400);
    expect((await POST(imageRequest({ query: "videoId=7" }))).status).toBe(400);
    expect((await POST(imageRequest({ query: `videoId=7&file=${encodeURIComponent("../x.jpg")}` }))).status).toBe(400);
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("Content-Type không phải ảnh → 415", async () => {
    expect((await POST(imageRequest({ type: "text/html" }))).status).toBe(415);
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("Content-Length > 4 MB → 413 trước khi đọc body", async () => {
    const response = await POST(imageRequest({ length: String(WEB_IMAGE_MAX_BYTES + 1) }));
    expect(response.status).toBe(413);
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it("body thật > 4 MB dù không khai Content-Length → 413", async () => {
    const response = await POST(imageRequest({ size: WEB_IMAGE_MAX_BYTES + 1 }));
    expect(response.status).toBe(413);
  });

  it.each([404, 409, 415, 502])("lỗi %i từ hàng vẽ được trả nguyên mã", async (status) => {
    mocks.complete.mockRejectedValue(new WebArtistInputError(status, "lý do"));
    const response = await POST(imageRequest({}));
    expect(response.status).toBe(status);
    expect((await response.json()).error).toBe("lý do");
  });

  it("lỗi bất ngờ → 500", async () => {
    mocks.complete.mockRejectedValue(new Error("boom"));
    expect((await POST(imageRequest({}))).status).toBe(500);
  });
});
