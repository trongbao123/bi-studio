import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const executed: unknown[] = [];
  return { executed, db: () => ({ execute: async (query: unknown) => { executed.push(query); return { rowCount: 3 }; } }) };
});
vi.mock("@/db", () => ({ db: mocks.db }));

import { CALL_LOG_MAX_ROWS, CALL_LOG_RETENTION_DAYS, pruneCallLog } from "./call-log-store";

beforeEach(() => { mocks.executed.length = 0; vi.stubEnv("DATABASE_URL", "postgres://test"); });

describe("pruneCallLog (AC-4)", () => {
  it("giữ 30 ngày và tối đa 50.000 dòng", () => {
    expect(CALL_LOG_RETENTION_DAYS).toBe(30);
    expect(CALL_LOG_MAX_ROWS).toBe(50_000);
  });
  it("chạy hai lệnh xoá (quá hạn, quá trần) và trả tổng dòng đã xoá", async () => {
    await expect(pruneCallLog()).resolves.toBe(6);
    expect(mocks.executed).toHaveLength(2);
  });
  it("không có DATABASE_URL thì bỏ qua, trả 0", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(pruneCallLog()).resolves.toBe(0);
    expect(mocks.executed).toHaveLength(0);
  });
});
