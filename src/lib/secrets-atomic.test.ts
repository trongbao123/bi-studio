import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** DB giả giữ blob secrets; áp đúng ngữ nghĩa `value || jsonb_build_object(env, enc)` đọc từ SQL đã render. */
const { dbState } = vi.hoisted(() => ({
  dbState: { blob: {} as Record<string, string>, selects: 0, writes: 0, gate: null as Promise<void> | null },
}));

vi.mock("./crypto", () => ({
  canEncrypt: () => true,
  encrypt: (plain: string) => `enc:${plain}`,
  decrypt: (stored: string) => stored.replace("enc:", ""),
}));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: async () => {
          dbState.selects++;
          return [{ value: { ...dbState.blob } }];
        },
      }),
    }),
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: async (config: { set: { value: Parameters<PgDialect["sqlToQuery"]>[0] } }) => {
          await dbState.gate;
          const query = new PgDialect().sqlToQuery(config.set.value);
          const [envName, encrypted] = query.params as string[];
          dbState.writes++;
          if (query.sql.includes("||")) dbState.blob = { ...dbState.blob, [envName]: encrypted };
          else {
            dbState.blob = Object.fromEntries(Object.entries(dbState.blob).filter(([name]) => name !== envName));
          }
        },
      }),
    }),
  }),
}));

beforeEach(() => {
  dbState.blob = {};
  dbState.selects = 0;
  dbState.writes = 0;
  dbState.gate = null;
  process.env.DATABASE_URL = "postgres://fake";
  vi.resetModules();
});

describe("saveSecret cập nhật nguyên tử từng khoá", () => {
  it("hai lần lưu khác khoá xen nhau (Pro và Plus xoay token cùng lúc) không mất khoá nào", async () => {
    let open: () => void = () => {};
    dbState.gate = new Promise<void>((resolve) => (open = resolve));
    const { saveSecret } = await import("./secrets");
    const saving = Promise.all([saveSecret("CODEX_AUTH_JSON", "token-pro"), saveSecret("CODEX_TEXT_AUTH_JSON", "token-plus")]);
    open();
    await saving;
    expect(dbState.blob).toEqual({ CODEX_AUTH_JSON: "enc:token-pro", CODEX_TEXT_AUTH_JSON: "enc:token-plus" });
  });

  it("không đọc cả blob trước khi ghi (chỉ loadSecrets sau khi lưu mới đọc)", async () => {
    const { saveSecret } = await import("./secrets");
    await saveSecret("CODEX_AUTH_JSON", "a");
    expect(dbState.writes).toBe(1);
    expect(dbState.selects).toBe(1);
  });

  it("xoá (value null) chỉ bỏ đúng một khoá", async () => {
    dbState.blob = { CODEX_AUTH_JSON: "enc:a", CODEX_TEXT_AUTH_JSON: "enc:b" };
    const { saveSecret } = await import("./secrets");
    await saveSecret("CODEX_AUTH_JSON", null);
    expect(dbState.blob).toEqual({ CODEX_TEXT_AUTH_JSON: "enc:b" });
  });

  it("tên khoá lạ bị từ chối", async () => {
    const { saveSecret } = await import("./secrets");
    await expect(saveSecret("KHONG_CO", "x")).rejects.toThrow("Key không hợp lệ");
  });
});
