import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ record: vi.fn() }));

vi.mock("@/lib/story/web-writer-log", () => ({ recordWebWriteEvent: mocks.record }));

afterEach(() => vi.resetAllMocks());

describe("POST /api/web-writer/event", () => {
  it("WEB-EXT-ONE-minor thân không phải JSON trả 422, không phải 500", async () => {
    const response = await POST(new Request("http://localhost/api/web-writer/event", { method: "POST", body: "không phải json" }));

    expect(response.status).toBe(422);
  });

  it("ghi event khi thân hợp lệ", async () => {
    const response = await POST(new Request("http://localhost/api/web-writer/event", { method: "POST", body: JSON.stringify({ chapterId: 1, site: "gemini", message: "hỏng" }) }));

    expect(response.status).toBe(200);
    expect(mocks.record).toHaveBeenCalledTimes(1);
  });
});
