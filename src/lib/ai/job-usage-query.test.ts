import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], whereArg: vi.fn(), failing: false }));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: (condition: unknown) => {
          mocks.whereArg(condition);
          if (mocks.failing) return Promise.reject(new Error("db chết"));
          return Promise.resolve(mocks.rows);
        },
      }),
    }),
  }),
}));

import { loadJobUsage } from "./job-usage-query";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.failing = false;
  mocks.rows = [];
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

describe("loadJobUsage", () => {
  it("gom dòng DB thành thống kê theo việc trong cửa sổ ngày", async () => {
    mocks.rows = [{ day: "2026-12-13", job: "seo", provider: "codex-cli", model: "", calls: 3, failures: 1, quotaHits: 0, tokensIn: null, tokensOut: null, costMicros: null, durationMs: 3000, gpuSeconds: 0 }];
    const result = await loadJobUsage(7, new Date("2026-12-13T05:00:00Z"));
    expect(result.ok).toBe(true);
    expect(result.summary).toHaveLength(1);
    expect(result.summary[0]).toMatchObject({ job: "seo", calls: 3, avgDurationMs: 1000 });
  });

  it("DB lỗi thì trả ok=false và danh sách rỗng (trang vẫn dựng được)", async () => {
    mocks.failing = true;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(loadJobUsage(7)).resolves.toEqual({ ok: false, summary: [] });
  });

  it("không có DATABASE_URL thì không truy vấn", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(loadJobUsage(7)).resolves.toEqual({ ok: false, summary: [] });
    expect(mocks.whereArg).not.toHaveBeenCalled();
  });
});
