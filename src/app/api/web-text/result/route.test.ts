import { afterEach, describe, expect, it, vi } from "vitest";
import { WebTextConflictError } from "@/lib/web-text/web-text-conflict-error";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ submit: vi.fn() }));

vi.mock("@/lib/prompts/store", () => ({ ensurePromptPack: vi.fn() }));
vi.mock("@/lib/web-text/queue", () => ({ submitWebText: mocks.submit }));

afterEach(() => vi.resetAllMocks());

const post = (body: string) => POST(new Request("http://localhost/api/web-text/result", { method: "POST", body }));

describe("POST /api/web-text/result", () => {
  it("AC-2 trả bước kế", async () => {
    mocks.submit.mockResolvedValue({ done: true });
    const response = await post(JSON.stringify({ videoId: 7, turnId: "t", answer: "a" }));
    expect(await response.json()).toEqual({ done: true });
  });

  it("AC-8 sai lượt: 409 abandoned; thân sai: 422", async () => {
    mocks.submit.mockRejectedValue(new WebTextConflictError("cũ"));
    const stale = await post(JSON.stringify({ videoId: 7, turnId: "t", answer: "a" }));
    expect([stale.status, await stale.json()]).toEqual([409, { error: "cũ", abandoned: true }]);
    expect((await post("x")).status).toBe(422);
    expect((await post("{}")).status).toBe(422);
  });
});
