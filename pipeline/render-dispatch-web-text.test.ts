import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ conditions: [] as unknown[], waiting: [] as number[] }));

vi.mock("@/lib/web-artist/routing", () => ({ isWebArtistPrimary: () => Promise.resolve(false) }));
const waitingIds = vi.hoisted(() => vi.fn());
vi.mock("@/lib/web-text/records", () => ({ waitingWebTextVideoIds: waitingIds }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: vi.fn().mockResolvedValue(false) }));
vi.mock("@/db/transaction", () => ({
  withReservedTransaction: (work: (tx: unknown) => Promise<unknown>) => {
    const query = {
      from: () => query,
      innerJoin: () => query,
      where: (condition: unknown) => {
        captured.conditions.push(condition);

        return Promise.resolve([]);
      },
    };

    return Promise.resolve(work({ execute: () => Promise.resolve(), select: () => query }));
  },
}));

const queuedSql = async () => {
  const { reserveRenderJobs } = await import("./render-dispatch");
  await reserveRenderJobs();

  return new PgDialect().sqlToQuery(captured.conditions[0] as SQL);
};

beforeEach(() => {
  captured.conditions.length = 0;
  waitingIds.mockReset().mockImplementation(() => Promise.resolve(captured.waiting));
});

describe("AC-1 hàng đợi render bỏ video đang chờ chữ từ browser", () => {
  it("loại đúng video đang chờ", async () => {
    captured.waiting = [987654];
    expect((await queuedSql()).params).toContain(987654);
  });

  it("bắn lại đúng một video đã xong thì không đồng bộ lại cả hàng chờ", async () => {
    const { reserveRenderJobs } = await import("./render-dispatch");
    await reserveRenderJobs({ resumeId: 5 });
    expect(waitingIds).not.toHaveBeenCalled();
  });

  it("AC-6 không ai chờ thì điều kiện như cũ", async () => {
    captured.waiting = [];
    expect((await queuedSql()).sql).not.toMatch(/not in/i);
  });
});
