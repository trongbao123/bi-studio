import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writerBlock } from "./writer-desk";

const mocks = vi.hoisted(() => ({ autopilot: true, waiting: 0, filters: [] as unknown[] }));
vi.mock("@/db", () => ({
  db: () => ({
    select: (fields: Record<string, unknown>) => {
      const rows = "waiting" in fields ? [{ waiting: mocks.waiting }] : [{ id: 1, autopilot: mocks.autopilot }];
      const query = {
        from: () => query, innerJoin: () => query, orderBy: () => query, limit: () => query,
        where: (filter: unknown) => {
          mocks.filters.push(filter);

          return query;
        },
        then: (done: (value: unknown) => void) => done(rows),
      };

      return query;
    },
  }),
}));

describe("giới hạn tập chưa đăng", () => {
  beforeEach(() => {
    mocks.autopilot = true;
    mocks.waiting = 0;
    mocks.filters = [];
  });

  it("AC-1: đủ 2 tập chưa đăng hoặc kênh tạm dừng thì nghỉ", async () => {
    expect(await writerBlock()).toBeNull();
    mocks.waiting = 2;
    expect(await writerBlock()).toContain("2 tập chưa đăng");
    mocks.autopilot = false;
    expect(await writerBlock()).toContain("tạm dừng");
  });

  it("AC-1: tập bị khâu soát giữ lại vẫn tính là chưa đăng", async () => {
    await writerBlock();

    const { params } = new PgDialect().sqlToQuery(mocks.filters.at(-1) as SQL);
    expect(params).toContain("published");
    expect(params).not.toContain("held");
  });
});
