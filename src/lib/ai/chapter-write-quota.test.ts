import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** DB giả: đếm theo khoá, bản ghi override trần và lỗi giả lập. */
const { dbState } = vi.hoisted(() => ({
  dbState: {
    counts: new Map<string, number>(),
    limitRow: null as { value: unknown } | null,
    insertError: null as Error | null,
    insertedKeys: [] as string[],
    refundedKeys: [] as string[],
    updateError: null as Error | null,
  },
}));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: async (cond: Parameters<PgDialect["sqlToQuery"]>[0]) => {
          const params = new PgDialect().sqlToQuery(cond).params;
          const key = String(params.at(-1));
          if (key.startsWith("chapter_writes:")) {
            const count = dbState.counts.get(key);
            return count === undefined ? [] : [{ value: { count } }];
          }
          return dbState.limitRow ? [dbState.limitRow] : [];
        },
      }),
    }),
    update: () => ({
      set: () => ({
        where: async (cond: Parameters<PgDialect["sqlToQuery"]>[0]) => {
          if (dbState.updateError) throw dbState.updateError;
          const key = String(new PgDialect().sqlToQuery(cond).params.at(-1));
          dbState.refundedKeys.push(key);
          dbState.counts.set(key, Math.max((dbState.counts.get(key) ?? 0) - 1, 0));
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
  dbState.refundedKeys = [];
  dbState.updateError = null;
  process.env.DATABASE_URL = "postgres://fake";
  vi.resetModules();
});

const NOON_VN = new Date("2026-12-16T05:00:00Z");

describe("TOKEN-METER trần lượt viết chương mỗi ngày", () => {
  it("trần mặc định là 2: lượt 1-2 qua, lượt 3 bị chặn", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const { MAX_CHAPTER_WRITES_PER_DAY } = await import("@/lib/constants/chapter-write-quota.constant");
    expect(MAX_CHAPTER_WRITES_PER_DAY).toBe(2);
    expect(await tryReserveChapterWrite(NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(NOON_VN)).toBeNull();
  });

  it("10 tiến trình giữ suất song song: đúng 2 thắng", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const results = await Promise.all(Array.from({ length: 10 }, () => tryReserveChapterWrite(NOON_VN)));
    expect(results.filter(Boolean)).toHaveLength(2);
  });

  it("lifenew:5 khi còn 1 suất chỉ viết được 1", async () => {
    dbState.counts.set("chapter_writes:2026-12-16", 1);
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    let written = 0;
    for (let i = 0; i < 5; i++) {
      if (await tryReserveChapterWrite(NOON_VN)) written++;
    }
    expect(written).toBe(1);
  });

  it("hoàn suất đúng khoá ngày đã giữ, kể cả khi đã qua nửa đêm VN", async () => {
    const { tryReserveChapterWrite, refundChapterWrite, chapterWritesLeft } = await import("./chapter-write-quota");
    const slot = await tryReserveChapterWrite(new Date("2026-12-16T16:59:00Z"));
    expect(slot).toEqual({ dayKey: "chapter_writes:2026-12-16" });
    await refundChapterWrite(slot!);
    expect(dbState.refundedKeys).toEqual(["chapter_writes:2026-12-16"]);
    expect(await chapterWritesLeft(new Date("2026-12-16T16:59:00Z"))).toBe(2);
  });

  it("override 0 dừng hẳn, không ghi DB; override 5 nâng trần; giá trị hỏng về mặc định", async () => {
    const { tryReserveChapterWrite, readChapterWriteLimit } = await import("./chapter-write-quota");
    dbState.limitRow = { value: { limit: 0 } };
    expect(await tryReserveChapterWrite(NOON_VN)).toBeNull();
    expect(dbState.insertedKeys).toEqual([]);
    dbState.limitRow = { value: { limit: 5 } };
    expect(await readChapterWriteLimit()).toBe(5);
    for (const bad of [{ limit: -1 }, { limit: "x" }, { limit: 1.5 }, {}, null]) {
      dbState.limitRow = { value: bad };
      expect(await readChapterWriteLimit()).toBe(2);
    }
  });

  it("sang ngày VN mới thì đếm lại từ 0", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    expect(await tryReserveChapterWrite(NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(NOON_VN)).toBeNull();
    expect(await tryReserveChapterWrite(new Date("2026-12-16T17:00:00Z"))).toEqual({ dayKey: "chapter_writes:2026-12-17" });
  });

  it("DB lỗi khi giữ suất thì coi như hết suất, không ném", async () => {
    dbState.insertError = new Error("DB sập");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    expect(await tryReserveChapterWrite(NOON_VN)).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("lỗi hoàn suất chỉ ghi log, không ném", async () => {
    dbState.updateError = new Error("DB sập");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { refundChapterWrite } = await import("./chapter-write-quota");
    await expect(refundChapterWrite({ dayKey: "chapter_writes:2026-12-16" })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("không DATABASE_URL: đếm trong tiến trình theo trần mặc định, hoàn được", async () => {
    delete process.env.DATABASE_URL;
    const { tryReserveChapterWrite, refundChapterWrite } = await import("./chapter-write-quota");
    const first = await tryReserveChapterWrite(NOON_VN);
    await tryReserveChapterWrite(NOON_VN);
    expect(await tryReserveChapterWrite(NOON_VN)).toBeNull();
    await refundChapterWrite(first!);
    expect(await tryReserveChapterWrite(NOON_VN)).not.toBeNull();
    expect(dbState.insertedKeys).toEqual([]);
  });
});
