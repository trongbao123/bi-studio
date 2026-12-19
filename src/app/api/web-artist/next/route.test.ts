import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ claim: vi.fn() }));

vi.mock("@/lib/web-artist/queue", () => ({ claimNextWebImage: mocks.claim }));

afterEach(() => vi.resetAllMocks());

describe("POST /api/web-artist/next (AC-3)", () => {
  it("có mục → 200 { job }", async () => {
    const job = { videoId: 7, file: "long-img-0.jpg", prompt: "p", done: 0, total: 3 };
    mocks.claim.mockResolvedValue(job);
    const response = await POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ job });
  });

  it("hết việc → 200 { job: null }", async () => {
    mocks.claim.mockResolvedValue(null);
    const response = await POST();
    expect(await response.json()).toEqual({ job: null });
  });

  it("lỗi DB → 500 có thông điệp", async () => {
    mocks.claim.mockRejectedValue(new Error("db down"));
    const response = await POST();
    expect(response.status).toBe(500);
    expect((await response.json()).error).toContain("db down");
  });
});
