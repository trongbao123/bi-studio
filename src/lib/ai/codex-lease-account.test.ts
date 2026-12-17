import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Trạng thái DB giả dùng chung cho các test khoá làm mới token theo tài khoản Codex. */
const { dbState } = vi.hoisted(() => ({
  dbState: {
    insertedKeys: [] as string[],
    insertError: null as Error | null,
    insertBusy: false,
    selectConditions: [] as unknown[],
    deleteConditions: [] as unknown[],
    rows: [] as { value: unknown }[],
  },
}));

vi.mock("@/lib/crypto", () => ({ decrypt: (stored: string) => stored.replace("mã-hoá:", "") }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: async (condition: unknown) => {
          dbState.selectConditions.push(condition);
          return dbState.rows;
        },
      }),
    }),
    insert: () => ({
      values: (row: { key: string }) => ({
        onConflictDoUpdate: () => ({
          returning: async () => {
            if (dbState.insertError) throw dbState.insertError;
            if (dbState.insertBusy) return [];
            dbState.insertedKeys.push(row.key);
            return [{ key: row.key }];
          },
        }),
      }),
    }),
    delete: () => ({
      where: async (condition: unknown) => {
        dbState.deleteConditions.push(condition);
      },
    }),
  }),
}));

const dialect = new PgDialect();
const paramsOf = (condition: unknown) => dialect.sqlToQuery(condition as Parameters<PgDialect["sqlToQuery"]>[0]).params;
const staleAuth = JSON.stringify({ last_refresh: "2020-01-01T00:00:00Z", who: "plus-cũ" });
const freshAuth = () => JSON.stringify({ last_refresh: new Date().toISOString(), who: "plus-mới" });

beforeEach(() => {
  dbState.insertedKeys = [];
  dbState.insertError = null;
  dbState.insertBusy = false;
  dbState.selectConditions = [];
  dbState.deleteConditions = [];
  dbState.rows = [];
  delete process.env.CODEX_TEXT_AUTH_JSON;
  delete process.env.CODEX_AUTH_JSON;
  vi.resetModules();
});

describe("AC-8 khoá làm mới mặc định vẫn là của acc Pro", () => {
  it("acquire không truyền tài khoản ghi khoá codex_refresh_lease", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    await acquireCodexRefreshLease("run-1");
    expect(dbState.insertedKeys).toEqual(["codex_refresh_lease"]);
  });
});

describe("AC-6 khoá riêng cho acc Plus", () => {
  it("acquire(Plus) ghi khoá riêng, khác khoá của Pro", async () => {
    const { acquireCodexRefreshLease } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    await acquireCodexRefreshLease("run-1", Date.now(), CODEX_ACCOUNTS[CodexAccountId.Plus]);
    expect(dbState.insertedKeys).toEqual(["codex_text_refresh_lease"]);
  });

  it("đọc và nhả lease của Plus truy vấn đúng khoá của Plus", async () => {
    const { readCodexLease, releaseCodexRefreshLease } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const plus = CODEX_ACCOUNTS[CodexAccountId.Plus];
    await readCodexLease(plus);
    await releaseCodexRefreshLease("run-1", plus);
    expect(paramsOf(dbState.selectConditions[0])).toContain("codex_text_refresh_lease");
    expect(paramsOf(dbState.deleteConditions[0])).toContain("codex_text_refresh_lease");
  });

  it("readCodexAuthFromDb(Plus) đọc CODEX_TEXT_AUTH_JSON và không đụng CODEX_AUTH_JSON trong env", async () => {
    dbState.rows = [{ value: { CODEX_TEXT_AUTH_JSON: "mã-hoá:token-plus", CODEX_AUTH_JSON: "mã-hoá:token-pro" } }];
    process.env.CODEX_AUTH_JSON = "pro-trong-env";
    const { readCodexAuthFromDb } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const auth = await readCodexAuthFromDb(CODEX_ACCOUNTS[CodexAccountId.Plus]);
    expect(auth).toBe("token-plus");
    expect(process.env.CODEX_TEXT_AUTH_JSON).toBe("token-plus");
    expect(process.env.CODEX_AUTH_JSON).toBe("pro-trong-env");
  });

  it("readCodexAuthFromDb không truyền tài khoản vẫn đọc CODEX_AUTH_JSON (AC-8)", async () => {
    dbState.rows = [{ value: { CODEX_TEXT_AUTH_JSON: "mã-hoá:token-plus", CODEX_AUTH_JSON: "mã-hoá:token-pro" } }];
    const { readCodexAuthFromDb } = await import("./codex-lease");
    expect(await readCodexAuthFromDb()).toBe("token-pro");
  });
});

describe("withCodexAccountAuth — cổng trong tiến trình theo tài khoản", () => {
  it("hai lượt cùng cần làm mới token Plus chạy lần lượt, lượt sau dùng token đã mới", async () => {
    process.env.CODEX_TEXT_AUTH_JSON = staleAuth;
    dbState.insertError = new Error("không có DB");
    const { withCodexAccountAuth } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const plus = CODEX_ACCOUNTS[CodexAccountId.Plus];
    let active = 0;
    let maxActive = 0;
    const seen: string[] = [];
    const run = (auth: string) => {
      active++;
      maxActive = Math.max(maxActive, active);
      seen.push(auth);
      return new Promise<void>((resolve) =>
        setTimeout(() => {
          process.env.CODEX_TEXT_AUTH_JSON = freshAuth();
          active--;
          resolve();
        }, 5),
      );
    };
    await Promise.all([withCodexAccountAuth(plus, run), withCodexAccountAuth(plus, run)]);
    expect(maxActive).toBe(1);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(staleAuth);
    expect(seen[1]).toContain("plus-mới");
  });

  it("DOCTOR-PER-ACT A: lỗi của fn (vd schema) không bị log thành lỗi làm mới token", async () => {
    process.env.CODEX_TEXT_AUTH_JSON = staleAuth;
    dbState.insertError = new Error("không có DB");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { withCodexAccountAuth } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const plus = CODEX_ACCOUNTS[CodexAccountId.Plus];
    await expect(withCodexAccountAuth(plus, async () => { throw new Error("invalid_json_schema: integer minimum"); })).rejects.toThrow("invalid_json_schema");
    await withCodexAccountAuth(plus, async () => undefined);
    expect(warn.mock.calls.map((call) => String(call[0])).join("\n")).not.toContain("Lượt làm mới token Codex trước đó lỗi");
    warn.mockRestore();
  });

  it("làm mới token Plus đang chạy không chặn acc Pro", async () => {
    process.env.CODEX_TEXT_AUTH_JSON = staleAuth;
    process.env.CODEX_AUTH_JSON = freshAuth();
    dbState.insertError = new Error("không có DB");
    const { withCodexAccountAuth } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    let releasePlus: () => void = () => {};
    const plusRun = withCodexAccountAuth(CODEX_ACCOUNTS[CodexAccountId.Plus], () => new Promise<void>((resolve) => (releasePlus = resolve)));
    await new Promise((resolve) => setTimeout(resolve, 5));
    const proResult = await withCodexAccountAuth(CODEX_ACCOUNTS[CodexAccountId.Pro], async () => "pro-xong");
    expect(proResult).toBe("pro-xong");
    releasePlus();
    await plusRun;
  });

  it("token còn mới thì chạy thẳng, không đụng DB", async () => {
    process.env.CODEX_TEXT_AUTH_JSON = freshAuth();
    dbState.insertError = new Error("không được gọi");
    const { withCodexAccountAuth } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const result = await withCodexAccountAuth(CODEX_ACCOUNTS[CodexAccountId.Plus], async (auth) => auth);
    expect(result).toContain("plus-mới");
    expect(dbState.insertedKeys).toEqual([]);
  });

  it("codexNeedsRefresh được export từ codex-lease (dùng chung đường chữ và đường vẽ)", async () => {
    const { codexNeedsRefresh } = await import("./codex-lease");
    expect(codexNeedsRefresh(staleAuth)).toBe(true);
    expect(codexNeedsRefresh(freshAuth())).toBe(false);
  });
});

describe("huỷ khi đang chờ lease (req.signal)", () => {
  it("lease bị job khác giữ: signal huỷ giữa lúc chờ thì ném AbortError, không gọi fn", async () => {
    process.env.CODEX_TEXT_AUTH_JSON = staleAuth;
    dbState.insertBusy = true;
    dbState.rows = [{ value: { holder: "job-khác", expiresAt: Date.now() + 60_000 } }];
    const { runCodexRefreshUnderLease } = await import("./codex-lease");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const controller = new AbortController();
    const fn = vi.fn(async () => "không được chạy");
    const sleep = vi.fn(async () => controller.abort(new Error("huỷ")));
    const waiting = runCodexRefreshUnderLease({
      holder: "run-1",
      account: CODEX_ACCOUNTS[CodexAccountId.Plus],
      signal: controller.signal,
      fn,
      currentAuth: () => staleAuth,
      readAuth: async () => staleAuth,
      readLease: async () => ({ holder: "job-khác", expiresAt: Date.now() + 60_000 }),
      needsRefresh: () => true,
      sleep,
      pollMs: 1,
    });
    await expect(waiting).rejects.toThrow("huỷ");
    expect(fn).not.toHaveBeenCalled();
    expect(sleep).toHaveBeenCalledTimes(1);
  });
});
