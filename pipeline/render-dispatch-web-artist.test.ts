import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ conditions: [] as unknown[] }));

vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: vi.fn().mockResolvedValue(false) }));
vi.mock("@/db/transaction", () => ({
  withReservedTransaction: async (work: (tx: unknown) => Promise<unknown>) => {
    const query = {
      from: () => query,
      innerJoin: () => query,
      where: (condition: unknown) => {
        captured.conditions.push(condition);

        return Promise.resolve([]);
      },
    };
    const tx = { execute: async () => undefined, select: () => query };

    return work(tx);
  },
}));

describe("hàng đợi render bỏ video đang chờ extension vẽ ảnh (cùng pattern notSlimRewriting)", () => {
  beforeEach(() => {
    captured.conditions.length = 0;
  });

  it("reserveRenderJobs loại video còn mục pending trong hàng vẽ khỏi queuedRenderRows", async () => {
    const { reserveRenderJobs } = await import("./render-dispatch");
    await reserveRenderJobs();
    const [queuedCondition] = captured.conditions;
    const { sql: text, params } = new PgDialect().sqlToQuery(queuedCondition as SQL);
    expect(params).toContain("web_artist:");
    expect(text).toMatch(/not exists/i);
  });
});
