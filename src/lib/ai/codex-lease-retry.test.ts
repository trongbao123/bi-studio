import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Written = { holder: string; expiresAt: number };
const { script } = vi.hoisted(() => ({
  script: {
    acquires: [] as Array<boolean | Error>,
    fallbackAcquire: false,
    written: [] as Array<{ holder: string; expiresAt: number }>,
    lease: null as { holder: string; expiresAt: number } | null,
    secretsRow: null as Record<string, string> | null,
    selectError: null as Error | null,
    released: 0,
    acquireCalls: 0,
  },
}));

vi.mock("@/lib/crypto", () => ({ decrypt: (stored: string) => stored.replace("mã-hoá:", "") }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: async () => {
          if (script.selectError) throw script.selectError;
          if (script.secretsRow) return [{ value: script.secretsRow }];
          return script.lease ? [{ value: script.lease }] : [];
        },
      }),
    }),
    insert: () => ({
      values: (row: { value: Written }) => ({
        onConflictDoUpdate: () => ({
          returning: async () => {
            script.acquireCalls++;
            const next = script.acquires.length ? script.acquires.shift()! : script.fallbackAcquire;
            if (next instanceof Error) throw next;
            if (next) script.written.push(row.value);
            return next ? [{ key: "codex_refresh_lease" }] : [];
          },
        }),
      }),
    }),
    delete: () => ({
      where: async () => {
        script.released++;
      },
    }),
  }),
}));

const STALE = "auth-cũ";
const FRESH = "auth-mới";
const LEASE_MS = 120_000;
const needsRefresh = (auth: string | undefined) => auth === STALE;
const noSleep = async () => {};
const OTHER_JOB_LEASE = () => ({ holder: "run-khác", expiresAt: Date.now() + LEASE_MS });

type Overrides = Partial<{
  fn: (auth: string) => Promise<unknown>;
  readAuth: () => Promise<string | undefined>;
  useDbAuth: boolean;
  readLease: () => Promise<{ holder: string; expiresAt: number } | null>;
}>;

async function run(overrides: Overrides = {}) {
  const { runCodexRefreshUnderLease, readCodexLease, readCodexAuthFromDb } = await import("./codex-lease");
  return runCodexRefreshUnderLease({
    holder: "run-2",
    fn: overrides.fn ?? (async (auth: string) => auth),
    currentAuth: () => STALE,
    readAuth: overrides.useDbAuth ? readCodexAuthFromDb : (overrides.readAuth ?? (async () => STALE)),
    readLease: overrides.readLease ?? readCodexLease,
    needsRefresh,
    sleep: noSleep,
  });
}

describe("runCodexRefreshUnderLease (VIEW-ENGINE AC-1, case 21/22)", () => {
  beforeEach(() => {
    script.acquires = [];
    script.fallbackAcquire = false;
    script.written = [];
    script.lease = null;
    script.secretsRow = null;
    script.selectError = null;
    script.released = 0;
    script.acquireCalls = 0;
  });
  afterEach(() => vi.useRealTimers());

  it("case 22: giành được khoá nhưng DB đã có token mới → fn nhận token mới, nhả khoá, không refresh", async () => {
    script.acquires = [true];
    const fn = vi.fn(async (auth: string) => auth);
    const result = await run({ fn, readAuth: async () => FRESH });
    expect(result).toBe(FRESH);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(script.released).toBe(1);
  });

  it("case 21: fn chạy lâu hơn CODEX_LEASE_MS → khoá được gia hạn, không bao giờ có khoảng trống cho job khác", async () => {
    vi.useFakeTimers();
    script.acquires = [true];
    script.fallbackAcquire = true;
    const drawTimeMs = 3 * LEASE_MS;
    const fn = vi.fn(() => new Promise<string>((resolve) => setTimeout(() => resolve("đã vẽ"), drawTimeMs)));
    const pending = run({ fn });
    await vi.advanceTimersByTimeAsync(drawTimeMs);
    expect(await pending).toBe("đã vẽ");
    expect(script.written.length).toBeGreaterThan(2);
    script.written.slice(1).forEach((renewal, index) => {
      const renewedAt = renewal.expiresAt - LEASE_MS;
      expect(script.written[index].expiresAt).toBeGreaterThan(renewedAt);
    });
    expect(script.released).toBe(1);
    const callsAfterDone = script.acquireCalls;
    await vi.advanceTimersByTimeAsync(drawTimeMs);
    expect(script.acquireCalls).toBe(callsAfterDone);
  });

  it("gia hạn thất bại (mất khoá) → chỉ cảnh báo, lượt vẽ đang chạy vẫn xong", async () => {
    vi.useFakeTimers();
    script.acquires = [true];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fn = vi.fn(() => new Promise<string>((resolve) => setTimeout(() => resolve("đã vẽ"), 2 * LEASE_MS)));
    const pending = run({ fn });
    await vi.advanceTimersByTimeAsync(2 * LEASE_MS);
    expect(await pending).toBe("đã vẽ");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("busy: chờ tới khi DB có token mới → dùng token mới, không xin lại khoá", async () => {
    script.acquires = [false];
    script.lease = OTHER_JOB_LEASE();
    const reads = [STALE, STALE, FRESH];
    const fn = vi.fn(async (auth: string) => auth);
    const result = await run({ fn, readAuth: async () => reads.shift() ?? FRESH });
    expect(result).toBe(FRESH);
    expect(script.acquireCalls).toBe(1);
    expect(script.released).toBe(0);
  });

  it("busy: thấy khoá trống (holder chết, hết hạn) → quay lại giành khoá rồi tự refresh", async () => {
    script.acquires = [false, true];
    script.lease = { holder: "run-chết", expiresAt: Date.now() - 1 };
    const fn = vi.fn(async (auth: string) => auth);
    const result = await run({ fn });
    expect(result).toBe(STALE);
    expect(script.acquireCalls).toBe(2);
    expect(script.released).toBe(1);
  });

  it("busy mãi, token không mới, khoá không trống → quá trần chờ thì ném lỗi tiếng Việt, không gọi fn", async () => {
    script.lease = OTHER_JOB_LEASE();
    const fn = vi.fn(async () => "x");
    await expect(run({ fn })).rejects.toThrow(/Token Codex đang được job khác làm mới quá lâu/);
    expect(fn).not.toHaveBeenCalled();
    expect(script.released).toBe(0);
  });

  it("DB lỗi khi xin khoá → rơi về hành vi cũ, gọi fn bằng token hiện có", async () => {
    script.acquires = [new Error("db chết")];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await run();
    expect(result).toBe(STALE);
    expect(script.released).toBe(0);
    warn.mockRestore();
  });

  it("fn ném lỗi khi đang giữ khoá → vẫn nhả khoá", async () => {
    script.acquires = [true];
    await expect(
      run({
        fn: async () => {
          throw new Error("vẽ hỏng");
        },
      }),
    ).rejects.toThrow("vẽ hỏng");
    expect(script.released).toBe(1);
  });

  it("case 30: giành khoá rồi đọc lại DB lỗi → nhả khoá, ném lỗi tiếng Việt, KHÔNG gọi fn bằng token trong env", async () => {
    script.acquires = [true];
    script.selectError = new Error("db chập chờn");
    const fn = vi.fn(async (auth: string) => auth);
    await expect(run({ fn, useDbAuth: true })).rejects.toThrow(/Không đọc được token Codex từ DB/);
    expect(fn).not.toHaveBeenCalled();
    expect(script.released).toBe(1);
  });

  it("case 30: job busy đọc DB lỗi trong lúc chờ → ném lỗi, không gọi fn", async () => {
    script.acquires = [false];
    script.selectError = new Error("db chập chờn");
    const fn = vi.fn(async (auth: string) => auth);
    await expect(run({ fn, useDbAuth: true })).rejects.toThrow(/Không đọc được token Codex từ DB/);
    expect(fn).not.toHaveBeenCalled();
  });

  it("đọc DB thành công → trả token đã giải mã và cập nhật process.env cho các lượt sau trong tiến trình", async () => {
    const { readCodexAuthFromDb } = await import("./codex-lease");
    const before = process.env.CODEX_AUTH_JSON;
    script.secretsRow = { CODEX_AUTH_JSON: `mã-hoá:${FRESH}` };
    try {
      expect(await readCodexAuthFromDb()).toBe(FRESH);
      expect(process.env.CODEX_AUTH_JSON).toBe(FRESH);
    } finally {
      if (before === undefined) delete process.env.CODEX_AUTH_JSON;
      else process.env.CODEX_AUTH_JSON = before;
    }
  });
});
