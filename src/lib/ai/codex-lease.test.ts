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

describe("waitForOtherCodexRefresh (VIEW-ENGINE AC-1, case 3) — chờ job kia làm mới, không tự refresh song song", () => {
  it("token đã mới ở lần đọc thứ hai thì dừng chờ sớm và trả bản mới", async () => {
    const { waitForOtherCodexRefresh } = await import("./codex-lease");
    const reads = ["auth-cũ", "auth-mới"];
    const readAuth = vi.fn(async () => reads.shift());
    const sleep = vi.fn(async () => {});
    const result = await waitForOtherCodexRefresh({ readAuth, needsRefresh: (auth) => auth === "auth-cũ", sleep, pollMs: 5_000 });
    expect(result).toBe("auth-mới");
    expect(readAuth).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("case 3: chờ hết CODEX_LEASE_MS mà token vẫn cũ → trả bản đọc MỚI NHẤT, không ném lỗi", async () => {
    const { waitForOtherCodexRefresh, CODEX_LEASE_MS } = await import("./codex-lease");
    let version = 0;
    const readAuth = vi.fn(async () => `auth-cũ-${++version}`);
    const slept: number[] = [];
    const sleep = async (ms: number) => {
      slept.push(ms);
    };
    const result = await waitForOtherCodexRefresh({ readAuth, needsRefresh: () => true, sleep, pollMs: 10_000 });
    const totalSlept = slept.reduce((sum, ms) => sum + ms, 0);
    expect(totalSlept).toBeGreaterThanOrEqual(CODEX_LEASE_MS);
    expect(totalSlept).toBeLessThanOrEqual(CODEX_LEASE_MS + 10_000);
    expect(result).toBe(`auth-cũ-${version}`);
  });

  it("token mới ngay lần đọc đầu thì không ngủ phút nào", async () => {
    const { waitForOtherCodexRefresh } = await import("./codex-lease");
    const sleep = vi.fn(async () => {});
    const result = await waitForOtherCodexRefresh({ readAuth: async () => "auth-mới", needsRefresh: () => false, sleep });
    expect(result).toBe("auth-mới");
    expect(sleep).not.toHaveBeenCalled();
  });
});

