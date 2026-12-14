import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const onConflictDoUpdate = vi.fn(async () => undefined);
  const values = vi.fn<(row: unknown) => { onConflictDoUpdate: typeof onConflictDoUpdate }>(() => ({ onConflictDoUpdate }));
  return { values, onConflictDoUpdate, db: () => ({ insert: () => ({ values }) }) };
});
vi.mock("@/db", () => ({ db: mocks.db }));

import { recordUsage, withJob } from "./usage";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

describe("recordUsage", () => {
  it("chỉ ghi dòng đếm theo model cho quota, KHÔNG còn ghi dòng _role: (không ai đọc)", async () => {
    await withJob("film-editor", () => recordUsage("claude-opus-5-5 (gói)", false));
    expect(mocks.values).toHaveBeenCalledTimes(1);
    expect(mocks.values.mock.calls[0][0]).toMatchObject({ model: "claude-opus-5-5 (gói)", calls: 1 });
  });

  it("lượt bị chặn quota chỉ đánh dấu limited, không cộng calls", async () => {
    await recordUsage("gemini-x", true);
    expect(mocks.values.mock.calls[0][0]).toMatchObject({ model: "gemini-x", calls: 0, limited: true });
  });
});

describe("withJob", () => {
  it("chạy hàm và trả kết quả, kể cả khi không có job", async () => {
    expect(await withJob("video-qc", async () => 1)).toBe(1);
    expect(await withJob(undefined, async () => 2)).toBe(2);
  });
});
