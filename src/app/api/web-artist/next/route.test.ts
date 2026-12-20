import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ claim: vi.fn(), dispatchReady: vi.fn(), isPrimary: vi.fn() }));

vi.mock("@/lib/web-artist/queue", () => ({ claimNextWebImage: mocks.claim, dispatchReadyWebArt: mocks.dispatchReady }));

vi.mock("@/lib/web-artist/routing", () => ({ isWebArtistPrimary: mocks.isPrimary }));

beforeEach(() => mocks.isPrimary.mockResolvedValue(true));
afterEach(() => vi.resetAllMocks());

describe("POST /api/web-artist/next (AC-3)", () => {
  it("có mục → 200 { job }", async () => {
    const job = { videoId: 7, file: "long-img-0.jpg", prompt: "p", done: 0, total: 3, width: 1280, height: 768, aspect: "16:9" };
    const claim = { job, waiting: 0, retryAfterMs: 60_000 };
    mocks.claim.mockResolvedValue(claim);
    const response = await POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(claim);
  });

  it("hết việc thật → 200 { job: null, waiting: 0 }", async () => {
    mocks.claim.mockResolvedValue({ job: null, waiting: 0, retryAfterMs: 60_000 });
    const response = await POST();
    expect(await response.json()).toEqual({ job: null, waiting: 0, retryAfterMs: 60_000 });
  });

  it("còn mục đang bị giữ → trả waiting và retryAfterMs để extension hỏi lại", async () => {
    mocks.claim.mockResolvedValue({ job: null, waiting: 2, retryAfterMs: 60_000 });
    const body = await (await POST()).json();
    expect(body).toMatchObject({ job: null, waiting: 2, retryAfterMs: 60_000 });
  });

  it("thử dispatch video đã đủ ảnh trước khi giao việc (tách khỏi hàm lấy việc)", async () => {
    mocks.claim.mockResolvedValue({ job: null, waiting: 0, retryAfterMs: 60_000 });
    await POST();
    expect(mocks.dispatchReady).toHaveBeenCalledTimes(1);
  });

  it("web không đứng đầu routing → idle, không giao mục, vẫn dispatch video đã đủ ảnh", async () => {
    mocks.isPrimary.mockResolvedValue(false);
    const body = await (await POST()).json();
    expect(body).toMatchObject({ job: null, waiting: 0 });
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.dispatchReady).toHaveBeenCalledTimes(1);
  });

  it("lỗi DB → 500 có thông điệp", async () => {
    mocks.claim.mockRejectedValue(new Error("db down"));
    const response = await POST();
    expect(response.status).toBe(500);
    expect((await response.json()).error).toContain("db down");
  });
});
