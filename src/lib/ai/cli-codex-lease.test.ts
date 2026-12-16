import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Trạng thái giả: token trong DB, các khoá đã ghi, token CLI đã nhận. */
const { state } = vi.hoisted(() => ({
  state: { dbAuth: "", insertedKeys: [] as string[], authSeenByCli: [] as string[], persisted: [] as string[] },
}));

vi.mock("@/lib/crypto", () => ({ decrypt: (stored: string) => stored.replace("mã-hoá:", "") }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [{ value: { CODEX_TEXT_AUTH_JSON: `mã-hoá:${state.dbAuth}` } }] }) }),
    insert: () => ({
      values: (row: { key: string }) => ({
        onConflictDoUpdate: () => ({
          returning: async () => {
            state.insertedKeys.push(row.key);
            return [{ key: row.key }];
          },
        }),
      }),
    }),
    delete: () => ({ where: async () => {} }),
  }),
}));
vi.mock("./studio-pause", () => ({ waitForStudioAi: async () => {} }));
vi.mock("./usage", () => ({ recordUsage: async () => {} }));
vi.mock("./codex-limits", () => ({ recordCodexLimits: async () => {} }));
vi.mock("./cli-process", () => ({
  runTextCli: async (cmd: { env: Record<string, string>; outFile?: string }) => {
    state.authSeenByCli.push(await readFile(path.join(cmd.env.CODEX_HOME, "auth.json"), "utf8"));
    await mkdir(path.dirname(cmd.outFile!), { recursive: true });
    await writeFile(cmd.outFile!, "trả lời");
    return { code: 0, stdout: "", stderr: "" };
  },
}));

const staleAuth = JSON.stringify({ last_refresh: "2020-01-01T00:00:00Z", who: "cũ" });
const freshAuth = JSON.stringify({ last_refresh: new Date().toISOString(), who: "mới-từ-DB" });

beforeEach(() => {
  state.dbAuth = freshAuth;
  state.insertedKeys = [];
  state.authSeenByCli = [];
  state.persisted = [];
  process.env.CODEX_TEXT_AUTH_JSON = staleAuth;
  vi.resetModules();
});

describe("AC-6 đường chữ của acc Plus dùng cùng lease với đường vẽ", () => {
  it("token trong env đã cũ → xin khoá Plus, đọc token mới từ DB và chạy CLI bằng token đó (không làm mới bằng token cũ)", async () => {
    const { CliProvider } = await import("./cli");
    const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
    const { CodexAccountId } = await import("./enums/CodexAccountId.enum");
    const provider = new CliProvider("codex", staleAuth, "", async (fresh) => void state.persisted.push(fresh), CODEX_ACCOUNTS[CodexAccountId.Plus]);
    const text = await provider.generateText({ system: "s", prompt: "p" });
    expect(text).toBe("trả lời");
    expect(state.insertedKeys).toContain("codex_text_refresh_lease");
    expect(state.authSeenByCli).toEqual([freshAuth]);
    expect(state.persisted).toEqual([]);
  });

  it("không truyền tài khoản (provider cũ) thì chạy thẳng token đã nạp, không đụng khoá", async () => {
    const { CliProvider } = await import("./cli");
    const provider = new CliProvider("codex", staleAuth, "", undefined);
    await provider.generateText({ system: "s", prompt: "p" });
    expect(state.insertedKeys).toEqual([]);
    expect(state.authSeenByCli).toEqual([staleAuth]);
  });
});
