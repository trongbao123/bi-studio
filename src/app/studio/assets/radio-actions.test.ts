import { afterEach, expect, it, vi } from "vitest";
import { searchPixabay } from "./radio-actions";
import { isStudioAuthorized } from "@/lib/studio-auth";

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("chỉ trả dữ liệu xem trước từ CDN cho chủ kênh", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  vi.stubEnv("PIXABAY_API_KEY", "server-only-test-value");
  const version = { width: 1920, height: 1080, url: "https://cdn.pixabay.com/video/31.mp4", thumbnail: "https://cdn.pixabay.com/video/31.jpg" };
  const hit = { id: 31, pageURL: "https://pixabay.com/videos/id-31/", duration: 20, videos: { small: version }, extra: "server-only-test-value" };
  const request = vi.fn().mockResolvedValue(Response.json({ hits: [hit] }));
  vi.stubGlobal("fetch", request);
  const result = await searchPixabay("river");
  expect(result).toEqual([{ id: 31, seconds: 20, previewUrl: version.url, posterUrl: version.thumbnail, pageUrl: hit.pageURL }]);
  expect(new URL(request.mock.calls[0][0]).searchParams.get("key")).toBe("server-only-test-value");
});

it("chặn tìm kiếm trước khi gọi Pixabay khi thiếu phiên Studio", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(false);
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await expect(searchPixabay("river")).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it("ẩn lỗi mạng có chứa URL truy vấn khỏi kết quả action", async () => {
  vi.mocked(isStudioAuthorized).mockResolvedValue(true);
  vi.stubEnv("PIXABAY_API_KEY", "server-only-test-value");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network: ?key=server-only-test-value")));
  await expect(searchPixabay("river")).rejects.toThrow(/^Chưa thể lấy kết quả từ Pixabay\.$/);
});
