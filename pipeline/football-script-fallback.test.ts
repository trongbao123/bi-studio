import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { RoutedJsonRequest, RoutedTextProvider } from "@/lib/ai/types";
import { withWriterFallback } from "./football-script-fallback";

const schema = z.object({ ok: z.boolean() });

function providerFailing(jobs: string[]) {
  const asked: string[] = [];
  const generateJson = vi.fn(async (request: RoutedJsonRequest<unknown>) => {
    asked.push(request.job);
    if (jobs.includes(request.job)) {
      throw new Error(`hết đường cho ${request.job}`);
    }

    return { ok: true };
  });
  const ai = { name: "giả", generateText: vi.fn(), generateJson } as unknown as RoutedTextProvider;

  return { ai, asked };
}

const request = (job: "producer" | "script-critic" | "writer", signal?: AbortSignal) => ({ system: "", prompt: "", schema, job, signal });

describe("withWriterFallback", () => {
  it.each(["producer", "script-critic"] as const)("%s hỏng hết chuỗi thì hỏi quyền rồi hỏi lại bằng chuỗi của việc viết", async (job) => {
    const { ai, asked } = providerFailing([job]);
    const authorize = vi.fn(async () => undefined);
    const answer = await withWriterFallback({ ai, authorize }).generateJson(request(job));

    expect(answer).toEqual({ ok: true });
    expect(asked).toEqual([job, "writer"]);
    expect(authorize).toHaveBeenCalledOnce();
  });

  it("đạt ngay thì không gọi thêm", async () => {
    const { ai, asked } = providerFailing([]);
    await withWriterFallback({ ai, authorize: async () => undefined }).generateJson(request("producer"));

    expect(asked).toEqual(["producer"]);
  });

  it("việc viết hỏng thì ném luôn, không lặp", async () => {
    const { ai, asked } = providerFailing(["writer"]);

    await expect(withWriterFallback({ ai, authorize: async () => undefined }).generateJson(request("writer"))).rejects.toThrow("writer");
    expect(asked).toEqual(["writer"]);
  });

  it("đã huỷ thì không hỏi lại", async () => {
    const { ai, asked } = providerFailing(["producer"]);
    const signal = AbortSignal.abort(new Error("mất chỗ"));

    await expect(withWriterFallback({ ai, authorize: async () => undefined }).generateJson(request("producer", signal))).rejects.toThrow("mất chỗ");
    expect(asked).toEqual(["producer"]);
  });
});
