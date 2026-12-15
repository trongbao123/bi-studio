import OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { QuotaExhaustedError } from "./gemini";
import { OpenRouterProvider } from "./openrouter";

const pause = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/ai/studio-pause", () => ({ waitForStudioAi: pause }));

vi.mock("./usage", () => ({ recordUsage: vi.fn() }));

const rateLimit = (message: string, retryAfter?: string) =>
  new OpenAI.RateLimitError(429, { message }, message, new Headers(retryAfter ? { "retry-after": retryAfter } : {}));
const reply = (content: string) => ({ choices: [{ message: { content }, finish_reason: "stop" }] });

function make(create: ReturnType<typeof vi.fn>) {
  const sleep = vi.fn(async () => {});
  const client = { chat: { completions: { create } } } as unknown as OpenAI;
  return { provider: new OpenRouterProvider("k", "google/gemma-4-31b-it:free", client, sleep), sleep };
}
const req = { system: "s", prompt: "p" };

describe("OpenRouterProvider", () => {
  it("trả text và nhớ model đã chạy", async () => {
    const create = vi.fn().mockResolvedValue(reply(" xin chào "));
    const { provider } = make(create);
    expect(await provider.generateText(req)).toBe("xin chào");
    expect(provider.lastModel).toBe("google/gemma-4-31b-it:free");
  });

  it("429 hết lượt NGÀY → QuotaExhaustedError, không retry", async () => {
    const create = vi.fn().mockRejectedValue(rateLimit("Rate limit exceeded: free-models-per-day"));
    const { provider, sleep } = make(create);
    await expect(provider.generateText(req)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(create).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("429 theo phút, retry-after ≤10s → chờ rồi thử lại 1 lần và thành công", async () => {
    const create = vi.fn().mockRejectedValueOnce(rateLimit("Rate limit exceeded: per minute", "3")).mockResolvedValueOnce(reply("ok"));
    const { provider, sleep } = make(create);
    expect(await provider.generateText(req)).toBe("ok");
    expect(sleep).toHaveBeenCalledWith(3000, undefined);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("429 theo phút lần 2 vẫn lỗi → ném lỗi thường (không phải Quota) để router chuyển AI", async () => {
    const create = vi.fn().mockRejectedValue(rateLimit("Rate limit exceeded: per minute", "2"));
    const { provider } = make(create);
    const err = await provider.generateText(req).catch((e) => e);
    expect(err).toBeInstanceOf(OpenAI.RateLimitError);
    expect(err).not.toBeInstanceOf(QuotaExhaustedError);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("429 theo phút nhưng retry-after >10s → không chờ, ném lỗi thường", async () => {
    const create = vi.fn().mockRejectedValue(rateLimit("Rate limit exceeded: per minute", "30"));
    const { provider, sleep } = make(create);
    await expect(provider.generateText(req)).rejects.toBeInstanceOf(OpenAI.RateLimitError);
    expect(sleep).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("generateJson trích JSON trong khối ```json và parse theo schema", async () => {
    const create = vi.fn().mockResolvedValue(reply('Đây:\n```json\n{"title":"A","n":2}\n```'));
    const { provider } = make(create);
    const out = await provider.generateJson({ ...req, schema: z.object({ title: z.string(), n: z.number() }) });
    expect(out).toEqual({ title: "A", n: 2 });
  });

  it("generateJson sai schema → ném lỗi zod", async () => {
    const create = vi.fn().mockResolvedValue(reply('{"title":1}'));
    const { provider } = make(create);
    await expect(provider.generateJson({ ...req, schema: z.object({ title: z.string() }) })).rejects.toThrow();
  });
});

it("waits again before a provider retry without consuming a second request", async () => {
  let resume!: () => void;
  const blocked = new Promise<void>((resolve) => { resume = resolve; });
  pause.mockClear().mockResolvedValueOnce(undefined).mockImplementationOnce(() => blocked);
  const create = vi.fn().mockRejectedValueOnce(rateLimit("Rate limit exceeded: per minute", "1")).mockResolvedValueOnce(reply("ok"));
  const { provider } = make(create);
  const pending = provider.generateText(req);
  try {
    await vi.waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenCalledTimes(1);
  } finally {
    resume();
    await pending;
  }
  expect(create).toHaveBeenCalledTimes(2);
});

it("AC-2 passes the generation deadline to the active HTTP request", async () => {
  const controller = new AbortController();
  const create = vi.fn().mockResolvedValue(reply("ok"));
  const { provider } = make(create);
  const request = { ...req, signal: controller.signal };
  await provider.generateText(request);
  expect(create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ signal: controller.signal }));
});
