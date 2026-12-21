import { afterEach, describe, expect, it, vi } from "vitest";
import { WebWriteConflictError } from "@/lib/story/web-write-conflict-error";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ submit: vi.fn(), record: vi.fn() }));

vi.mock("@/lib/prompts/store", () => ({ ensurePromptPack: vi.fn() }));
vi.mock("@/lib/story/web-writer", () => ({ submitWebPart: mocks.submit }));
vi.mock("@/lib/story/web-writer-log", () => ({ recordWebWriteEvent: mocks.record }));

afterEach(() => vi.resetAllMocks());

function post(body: unknown): Request {
  return new Request("http://localhost/api/web-writer/result", { method: "POST", body: JSON.stringify(body) });
}

describe("POST /api/web-writer/result", () => {
  it("nhận hồi và trả bước kế tiếp", async () => {
    mocks.submit.mockResolvedValue({ done: false, prompt: "tiếp", words: 900 });
    const response = await POST(post({ chapterId: 1, part: 1, answer: "x" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ done: false, prompt: "tiếp", words: 900 });
  });

  it("AC-4 hồi bị từ chối vì quá ngắn trả 422 để extension đổi web", async () => {
    mocks.submit.mockRejectedValue(new Error("quá ngắn"));
    const response = await POST(post({ chapterId: 1, part: 1, answer: "x" }));

    expect(response.status).toBe(422);
    expect((await response.json()).abandoned).toBeUndefined();
  });

  it("AC-7 chương bị khoá hoặc đã có truyện trả 409 abandoned để extension bỏ chương, không đổi web", async () => {
    mocks.submit.mockRejectedValue(new WebWriteConflictError("đang khoá"));
    const response = await POST(post({ chapterId: 1, part: 1, answer: "x" }));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "đang khoá", abandoned: true });
  });

  it("WEB-EXT-ONE-minor thân không phải JSON trả 422, không phải 500", async () => {
    const response = await POST(new Request("http://localhost/api/web-writer/result", { method: "POST", body: "không phải json" }));

    expect(response.status).toBe(422);
  });
});
