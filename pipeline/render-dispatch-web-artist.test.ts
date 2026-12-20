import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ conditions: [] as unknown[], webPrimary: true }));

vi.mock("@/lib/web-artist/routing", () => ({ isWebArtistPrimary: async () => captured.webPrimary }));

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
    captured.webPrimary = true;
  });

  it("reserveRenderJobs loại video còn mục pending trong hàng vẽ khỏi queuedRenderRows khi web đứng đầu routing", async () => {
    const { reserveRenderJobs } = await import("./render-dispatch");
    await reserveRenderJobs();
    const [queuedCondition] = captured.conditions;
    const { sql: text, params } = new PgDialect().sqlToQuery(queuedCondition as SQL);
    expect(params).toContain("web_artist:");
    expect(text).toMatch(/not exists/i);
  });

  it("đổi routing khỏi web: mục pending không còn loại video khỏi hàng đợi để renderVideo dựng bằng AI khác", async () => {
    captured.webPrimary = false;
    const { reserveRenderJobs } = await import("./render-dispatch");
    await reserveRenderJobs();
    const [queuedCondition] = captured.conditions;
    const { params } = new PgDialect().sqlToQuery(queuedCondition as SQL);
    expect(params).not.toContain("web_artist:");
  });
});
