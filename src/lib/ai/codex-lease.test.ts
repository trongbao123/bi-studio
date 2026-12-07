import { beforeEach, describe, expect, it, vi } from "vitest";

const LEASE_MS = 120_000;


const { store } = vi.hoisted(() => ({ store: { lease: null as { holder: string; expiresAt: number } | null } }));

/**
 * DB giả mô phỏng đúng ngữ nghĩa câu lệnh DUY NHẤT `insert ... on conflict do update ... where ... returning`:
 * chỉ ghi khi lease hiện tại trống/hết hạn/cùng holder, và `returning` trả dòng đã ghi (rỗng nếu thua).
 * "Bây giờ" suy ra từ `expiresAt - CODEX_LEASE_MS` của lease mới ghi.
 */
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => (store.lease ? [{ value: store.lease }] : []) }) }),
    insert: () => ({
      values: (row: { value: { holder: string; expiresAt: number } }) => ({
        onConflictDoUpdate: () => ({
          returning: async () => {
            const now = row.value.expiresAt - 120_000;
            const current = store.lease;
            const writable = !current || current.expiresAt <= now || current.holder === row.value.holder;
            if (!writable) return [];
            store.lease = row.value;
            return [{ key: "codex_refresh_lease" }];
          },
        }),
      }),
    }),
  }),
}));

describe("leaseIsFree (VIEW-ENGINE AC-1, case 2)", () => {
  it("lease còn hạn của job khác thì không trống", async () => {
    const { leaseIsFree } = await import("./codex-lease");
    expect(leaseIsFree({ holder: "run-1", expiresAt: 2_000 }, 1_000)).toBe(false);
  });

  it("lease đã hết hạn thì trống", async () => {
    const { leaseIsFree } = await import("./codex-lease");
    expect(leaseIsFree({ holder: "run-1", expiresAt: 900 }, 1_000)).toBe(true);
  });

  it("chưa có lease thì trống", async () => {
    const { leaseIsFree } = await import("./codex-lease");
    expect(leaseIsFree(null, 1_000)).toBe(true);
  });

  it("case 2: job giữ lease rồi chết, expiresAt đã qua 1ms thì trống", async () => {
    const { leaseIsFree } = await import("./codex-lease");
    expect(leaseIsFree({ holder: "run-chết", expiresAt: 999 }, 1_000)).toBe(true);
  });
});

describe("hằng số lease (VIEW-ENGINE AC-1)", () => {
  it("khoá và hạn lease đúng như plan", async () => {
    const lease = await import("./codex-lease");
    expect(lease.CODEX_LEASE_KEY).toBe("codex_refresh_lease");
    expect(lease.CODEX_LEASE_MS).toBe(LEASE_MS);
  });
});

describe("acquireCodexRefreshLease (VIEW-ENGINE AC-1, case 1/2)", () => {
  beforeEach(() => {
    store.lease = null;
  });

  it("case 1: hai job xin lease cùng lúc khi lease trống → đúng một job giành được", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    const results = await Promise.all([acquireCodexRefreshLease("run-1", 1_000), acquireCodexRefreshLease("run-2", 1_000)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results).toEqual([true, false]);
  });

  it("case 1: job đang giữ lease còn hạn thì job khác bị từ chối, lease giữ nguyên chủ", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    expect(await acquireCodexRefreshLease("run-1", 1_000)).toBe(true);
    expect(await acquireCodexRefreshLease("run-2", 1_000 + LEASE_MS - 1)).toBe(false);
    expect(store.lease?.holder).toBe("run-1");
  });

  it("lease ghi ra mang đúng holder và hạn = now + CODEX_LEASE_MS", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    await acquireCodexRefreshLease("run-1", 5_000);
    expect(store.lease).toEqual({ holder: "run-1", expiresAt: 5_000 + LEASE_MS });
  });

  it("case 2: job giữ lease rồi chết, quá hạn thì job khác giành được", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    store.lease = { holder: "run-chết", expiresAt: 999 };
    expect(await acquireCodexRefreshLease("run-2", 1_000)).toBe(true);
    expect(store.lease?.holder).toBe("run-2");
  });

  it("cùng holder xin lại thì được (gia hạn)", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    expect(await acquireCodexRefreshLease("run-1", 1_000)).toBe(true);
    expect(await acquireCodexRefreshLease("run-1", 2_000)).toBe(true);
  });
});
