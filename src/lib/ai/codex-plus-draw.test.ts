import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** DB giả: đếm theo khoá, bản ghi override trần và lỗi giả lập. */
const { dbState } = vi.hoisted(() => ({
  dbState: {
    counts: new Map<string, number>(),
    limitRow: null as { value: unknown } | null,
    insertError: null as Error | null,
    insertedKeys: [] as string[],
    updateCalls: 0,
    updateError: null as Error | null,
  },
}));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => (dbState.limitRow ? [dbState.limitRow] : []) }) }),
    update: () => ({
      set: () => ({
        where: async () => {
          if (dbState.updateError) throw dbState.updateError;
          dbState.updateCalls++;
        },
      }),
    }),
    insert: () => ({
      values: (row: { key: string }) => ({
        onConflictDoUpdate: (config: { setWhere: Parameters<PgDialect["sqlToQuery"]>[0] }) => ({
          returning: async () => {
            if (dbState.insertError) throw dbState.insertError;
            dbState.insertedKeys.push(row.key);
            const limit = Number(new PgDialect().sqlToQuery(config.setWhere).params.at(-1));
            const current = dbState.counts.get(row.key);
            if (current === undefined) {
              dbState.counts.set(row.key, 1);
              return [{ key: row.key }];
            }
            if (current >= limit) return [];
            dbState.counts.set(row.key, current + 1);
            return [{ key: row.key }];
          },
        }),
      }),
    }),
  }),
}));

beforeEach(() => {
  dbState.counts = new Map();
  dbState.limitRow = null;
  dbState.insertError = null;
  dbState.insertedKeys = [];
  dbState.updateCalls = 0;
  dbState.updateError = null;
  process.env.DATABASE_URL = "postgres://fake";
  vi.resetModules();
});

describe("AC-5 ngày theo giờ Việt Nam", () => {
  it("23:30 UTC đã sang ngày hôm sau ở Việt Nam (UTC+7)", async () => {
    const { vietnamDay } = await import("./codex-plus-draw");
    expect(vietnamDay(new Date("2026-12-15T23:30:00Z"))).toBe("2026-12-16");
    expect(vietnamDay(new Date("2026-12-16T16:59:00Z"))).toBe("2026-12-16");
    expect(vietnamDay(new Date("2026-12-16T17:00:00Z"))).toBe("2026-12-17");
  });
});

describe("AC-5 trần ảnh Plus mỗi ngày", () => {
  it("trần mặc định đúng số ảnh tối đa của 1 video Chuyện đời", async () => {
    const { CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT } = await import("@/lib/constants/codex-account.constant");
    const { LIFE_MAX_IMAGES } = await import("@/lib/story/life");
    expect(CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT).toBe(LIFE_MAX_IMAGES);
  });

  it("override trong app_settings thắng mặc định; giá trị hỏng thì về mặc định", async () => {
    const { readPlusDrawLimit } = await import("./codex-plus-draw");
    const { CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT } = await import("@/lib/constants/codex-account.constant");
    dbState.limitRow = { value: { limit: 12 } };
    expect(await readPlusDrawLimit()).toBe(12);
    dbState.limitRow = { value: { limit: 0 } };
    expect(await readPlusDrawLimit()).toBe(0);
    for (const bad of [{ limit: -3 }, { limit: "x" }, { limit: 2.5 }, {}, null]) {
      dbState.limitRow = { value: bad };
      expect(await readPlusDrawLimit()).toBe(CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT);
    }
    dbState.limitRow = null;
    expect(await readPlusDrawLimit()).toBe(CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT);
  });

  it("đặt chỗ đủ trần K rồi từ chối, kể cả khi N lượt đặt song song", async () => {
    dbState.limitRow = { value: { limit: 3 } };
    const { tryReservePlusDraw } = await import("./codex-plus-draw");
    const now = new Date("2026-12-16T05:00:00Z");
    const results = await Promise.all(Array.from({ length: 10 }, () => tryReservePlusDraw(now)));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await tryReservePlusDraw(now)).toBe(false);
  });

  it("sang ngày VN mới thì đếm lại từ 0 (khoá đếm theo ngày)", async () => {
    dbState.limitRow = { value: { limit: 1 } };
    const { tryReservePlusDraw } = await import("./codex-plus-draw");
    expect(await tryReservePlusDraw(new Date("2026-12-16T05:00:00Z"))).toBe(true);
    expect(await tryReservePlusDraw(new Date("2026-12-16T06:00:00Z"))).toBe(false);
    expect(await tryReservePlusDraw(new Date("2026-12-16T17:00:00Z"))).toBe(true);
    expect(dbState.insertedKeys).toEqual(["codex_plus_draw:2026-12-16", "codex_plus_draw:2026-12-16", "codex_plus_draw:2026-12-17"]);
  });

  it("trần 0 thì từ chối ngay, không ghi DB", async () => {
    dbState.limitRow = { value: { limit: 0 } };
    const { tryReservePlusDraw } = await import("./codex-plus-draw");
    expect(await tryReservePlusDraw()).toBe(false);
    expect(dbState.insertedKeys).toEqual([]);
  });

  it("DB lỗi thì coi như hết trần (không đốt lượt chữ của acc Plus)", async () => {
    dbState.insertError = new Error("DB sập");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tryReservePlusDraw } = await import("./codex-plus-draw");
    expect(await tryReservePlusDraw()).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("không có DATABASE_URL (chạy local) thì đếm trong tiến trình theo trần mặc định", async () => {
    delete process.env.DATABASE_URL;
    const { tryReservePlusDraw } = await import("./codex-plus-draw");
    const { CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT } = await import("@/lib/constants/codex-account.constant");
    const now = new Date("2026-12-16T05:00:00Z");
    for (let i = 0; i < CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT; i++) expect(await tryReservePlusDraw(now)).toBe(true);
    expect(await tryReservePlusDraw(now)).toBe(false);
    expect(dbState.insertedKeys).toEqual([]);
  });
});

describe("hoàn suất khi lượt Plus hỏng", () => {
  it("không DB: hoàn trả lại đúng 1 suất, không xuống âm", async () => {
    delete process.env.DATABASE_URL;
    const { tryReservePlusDraw, refundPlusDraw } = await import("./codex-plus-draw");
    const { CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT: limit } = await import("@/lib/constants/codex-account.constant");
    const now = new Date();
    for (let i = 0; i < limit; i++) await tryReservePlusDraw(now);
    expect(await tryReservePlusDraw(now)).toBe(false);
    await refundPlusDraw(now);
    expect(await tryReservePlusDraw(now)).toBe(true);
    expect(await tryReservePlusDraw(now)).toBe(false);
    for (let i = 0; i < limit + 5; i++) await refundPlusDraw(now);
    for (let i = 0; i < limit; i++) expect(await tryReservePlusDraw(now)).toBe(true);
    expect(await tryReservePlusDraw(now)).toBe(false);
  });

  it("có DB: hoàn bằng một câu UPDATE giảm đếm; lỗi DB chỉ ghi log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { refundPlusDraw } = await import("./codex-plus-draw");
    await refundPlusDraw();
    expect(dbState.updateCalls).toBe(1);
    dbState.updateError = new Error("DB sập");
    await expect(refundPlusDraw()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
