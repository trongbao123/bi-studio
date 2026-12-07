import { beforeEach, describe, expect, it, vi } from "vitest";

const { script } = vi.hoisted(() => ({ script: { acquires: [] as Array<boolean | Error>, released: 0, acquireCalls: 0 } }));

vi.mock("@/lib/secrets", () => ({ loadSecrets: async () => {} }));
vi.mock("@/db", () => ({
  db: () => ({
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: () => ({
          returning: async () => {
            script.acquireCalls++;
            const next = script.acquires.shift() ?? false;
            if (next instanceof Error) throw next;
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
const needsRefresh = (auth: string | undefined) => auth === STALE;
const noSleep = async () => {};

describe("runCodexRefreshUnderLease — job busy không bao giờ gọi fn bằng token cũ", () => {
  beforeEach(() => {
    script.acquires = [];
    script.released = 0;
    script.acquireCalls = 0;
  });

  it("chờ xong token vẫn cũ → xin lại lease, giành được thì chạy đường held và nhả lease", async () => {
    const { runCodexRefreshUnderLease } = await import("./codex-lease");
    script.acquires = [false, true];
    const fn = vi.fn(async (auth: string) => `vẽ bằng ${auth}`);
    const result = await runCodexRefreshUnderLease({ holder: "run-2", fn, currentAuth: () => STALE, readAuth: async () => STALE, needsRefresh, sleep: noSleep });
    expect(result).toBe(`vẽ bằng ${STALE}`);
    expect(script.acquireCalls).toBe(2);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(script.released).toBe(1);
  });

  it("busy cả hai vòng mà token vẫn cũ → ném lỗi tiếng Việt, không gọi fn", async () => {
    const { runCodexRefreshUnderLease } = await import("./codex-lease");
    script.acquires = [false, false];
    const fn = vi.fn(async () => "x");
    await expect(
      runCodexRefreshUnderLease({ holder: "run-2", fn, currentAuth: () => STALE, readAuth: async () => STALE, needsRefresh, sleep: noSleep }),
    ).rejects.toThrow(/Token Codex đang được job khác làm mới quá lâu/);
    expect(fn).not.toHaveBeenCalled();
    expect(script.released).toBe(0);
  });

  it("busy nhưng job kia đã lưu token mới → dùng token mới, không xin lease lần hai", async () => {
    const { runCodexRefreshUnderLease } = await import("./codex-lease");
    script.acquires = [false];
    const fn = vi.fn(async (auth: string) => auth);
    const result = await runCodexRefreshUnderLease({ holder: "run-2", fn, currentAuth: () => STALE, readAuth: async () => FRESH, needsRefresh, sleep: noSleep });
    expect(result).toBe(FRESH);
    expect(script.acquireCalls).toBe(1);
  });

  it("DB lỗi khi xin lease → rơi về hành vi cũ, gọi fn bằng token hiện có", async () => {
    const { runCodexRefreshUnderLease } = await import("./codex-lease");
    script.acquires = [new Error("db chết")];
    const fn = vi.fn(async (auth: string) => auth);
    const result = await runCodexRefreshUnderLease({ holder: "run-2", fn, currentAuth: () => STALE, readAuth: async () => STALE, needsRefresh, sleep: noSleep });
    expect(result).toBe(STALE);
    expect(script.released).toBe(0);
  });

  it("fn ném lỗi khi đang giữ lease → vẫn nhả lease", async () => {
    const { runCodexRefreshUnderLease } = await import("./codex-lease");
    script.acquires = [true];
    await expect(
      runCodexRefreshUnderLease({ holder: "run-1", fn: async () => { throw new Error("vẽ hỏng"); }, currentAuth: () => STALE, readAuth: async () => STALE, needsRefresh, sleep: noSleep }),
    ).rejects.toThrow("vẽ hỏng");
    expect(script.released).toBe(1);
  });
});
