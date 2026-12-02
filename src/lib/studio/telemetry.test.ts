import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { loadTaskBoard } from "./telemetry";

const queries = vi.hoisted(() => ({ select: vi.fn(), orderBy: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: queries.select }) }));

it("keeps active uploads ahead of the bounded completed video history", async () => {
  const builder = {
    from: vi.fn(), where: vi.fn(), orderBy: queries.orderBy, limit: vi.fn(), as: vi.fn(),
    innerJoin: vi.fn(), leftJoinLateral: vi.fn(), leftJoin: vi.fn(), $dynamic: vi.fn(),
    then: (resolve: (rows: unknown[]) => void) => resolve([]),
  };
  for (const method of [builder.from, builder.where, builder.orderBy, builder.limit,
    builder.innerJoin, builder.leftJoinLateral, builder.leftJoin, builder.$dynamic]) {
    method.mockReturnValue(builder);
  }
  queries.select.mockReturnValue(builder);
  builder.as.mockReturnValue({ status: undefined, attempt: undefined });

  await loadTaskBoard();

  const ranked = queries.orderBy.mock.calls.find((args) => args.length === 3)?.at(0) as SQL | undefined;
  expect(ranked).toBeDefined();
  const { sql } = new PgDialect().sqlToQuery(ranked!);
  expect(sql).toMatch(/upload_status" not in \('failed', 'uploading'\)/);
});
