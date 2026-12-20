import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ record: vi.fn() }));

vi.mock("@/lib/web-artist/queue", () => ({ recordWebImageEvent: mocks.record }));

afterEach(() => vi.resetAllMocks());

/** Request JSON giả của extension. */
function eventRequest(body: unknown): Request {
  return new Request("http://localhost/api/web-artist/event", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
}

describe("POST /api/web-artist/event", () => {
  it("failed hợp lệ → 200 ok và ghi sự kiện", async () => {
    const body = { videoId: 7, file: "long-img-0.jpg", kind: "failed", message: "hết giờ chờ ảnh" };
    const response = await POST(eventRequest(body));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mocks.record).toHaveBeenCalledWith(body);
  });

  it("limit hợp lệ → 200", async () => {
    const response = await POST(eventRequest({ videoId: 7, file: "a.jpg", kind: "limit", message: "hết hạn mức" }));
    expect(response.status).toBe(200);
  });

  it("sai kind, thiếu trường, videoId không phải số nguyên dương → 422", async () => {
    expect((await POST(eventRequest({ videoId: 7, file: "a.jpg", kind: "boom", message: "x" }))).status).toBe(422);
    expect((await POST(eventRequest({ videoId: 7, kind: "failed", message: "x" }))).status).toBe(422);
    expect((await POST(eventRequest({ videoId: -1, file: "a.jpg", kind: "failed", message: "x" }))).status).toBe(422);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("file không an toàn → 422", async () => {
    const response = await POST(eventRequest({ videoId: 7, file: "../x.jpg", kind: "failed", message: "x" }));
    expect(response.status).toBe(422);
  });

  it("body không phải JSON → 422", async () => {
    const response = await POST(new Request("http://localhost/api/web-artist/event", { method: "POST", body: "không phải json" }));
    expect(response.status).toBe(422);
  });
});
