import { PgDialect } from "drizzle-orm/pg-core";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** DB giả chỉ cho các nhánh không đụng SQL giữ suất: đọc trần, đọc trạng thái ngày, lỗi giả lập. */
const { dbState } = vi.hoisted(() => ({
  dbState: {
    limitRow: null as { value: unknown } | null,
    dayRow: null as { value: unknown } | null,
    selectError: null as Error | null,
    updateError: null as Error | null,
  },
}));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        where: async (cond: Parameters<PgDialect["sqlToQuery"]>[0]) => {
          if (dbState.selectError) throw dbState.selectError;
          const key = String(new PgDialect().sqlToQuery(cond).params.at(-1));
          const row = key === "chapter_writes_per_day" ? dbState.limitRow : dbState.dayRow;
          return row ? [row] : [];
        },
      }),
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          if (dbState.updateError) throw dbState.updateError;
        },
      }),
    }),
  }),
}));

const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
const NOON_VN = new Date("2026-12-16T05:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOON_VN);
  dbState.limitRow = null;
  dbState.dayRow = null;
  dbState.selectError = null;
  dbState.updateError = null;
  process.env.DATABASE_URL = "";
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => {
  if (ORIGINAL_DATABASE_URL === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = ORIGINAL_DATABASE_URL;
});

describe("TOKEN-METER trần chương mỗi ngày (đường trong tiến trình, cùng luật với DB)", () => {
  it("AC-1 trần mặc định 2: chương thứ 3 bị chặn", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const { MAX_CHAPTER_WRITES_PER_DAY } = await import("@/lib/constants/chapter-write-quota.constant");
    expect(MAX_CHAPTER_WRITES_PER_DAY).toBe(2);
    expect(await tryReserveChapterWrite(1, NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(2, NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(3, NOON_VN)).toBeNull();
  });

  it("hiển thị x/N: readChapterWriteUsage phản ánh số suất đã giữ và trần", async () => {
    const { tryReserveChapterWrite, readChapterWriteUsage } = await import("./chapter-write-quota");
    expect(await readChapterWriteUsage(NOON_VN)).toEqual({ used: 0, limit: 2, readable: true });
    await tryReserveChapterWrite(1, NOON_VN);
    expect(await readChapterWriteUsage(NOON_VN)).toEqual({ used: 1, limit: 2, readable: true });
  });

  it("cùng chương nhiều lượt trong ngày chỉ tốn 1 suất", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const first = await tryReserveChapterWrite(7, NOON_VN);
    const again = await tryReserveChapterWrite(7, NOON_VN);
    expect(first?.fresh).toBe(true);
    expect(again?.fresh).toBe(false);
    expect(await tryReserveChapterWrite(8, NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(9, NOON_VN)).toBeNull();
    expect(await tryReserveChapterWrite(7, NOON_VN)).not.toBeNull();
  });

  it("AC-3 lifenew:5 khi còn 1 suất chỉ viết được 1 chương", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    await tryReserveChapterWrite(1, NOON_VN);
    let written = 0;
    for (let id = 10; id < 15; id++) {
      if (await tryReserveChapterWrite(id, NOON_VN)) written++;
    }
    expect(written).toBe(1);
  });

  it("AC-6 sang ngày VN mới thì đếm lại từ 0, hoàn đúng khoá ngày đã giữ", async () => {
    const { tryReserveChapterWrite, refundChapterWrite } = await import("./chapter-write-quota");
    const late = await tryReserveChapterWrite(1, new Date("2026-12-16T16:59:00Z"));
    expect(late?.dayKey).toBe("chapter_writes:2026-12-16");
    await tryReserveChapterWrite(2, new Date("2026-12-16T16:59:00Z"));
    expect((await tryReserveChapterWrite(3, new Date("2026-12-16T17:00:00Z")))?.dayKey).toBe("chapter_writes:2026-12-17");
    await refundChapterWrite(late!);
    expect(await tryReserveChapterWrite(4, new Date("2026-12-16T17:30:00Z"))).not.toBeNull();
    expect(await tryReserveChapterWrite(5, new Date("2026-12-16T16:59:00Z"))).not.toBeNull();
  });

  it("AC-4 lỗi trước khi AI chạy thì hoàn suất (gỡ id chương)", async () => {
    const { tryReserveChapterWrite, withChapterWriteSlot } = await import("./chapter-write-quota");
    const slot = (await tryReserveChapterWrite(1))!;
    await expect(withChapterWriteSlot(slot, async () => { throw new Error("chương đã duyệt"); })).rejects.toThrow("chương đã duyệt");
    expect(await tryReserveChapterWrite(2)).not.toBeNull();
    expect(await tryReserveChapterWrite(3)).not.toBeNull();
  });

  it("AC-4 suất mới + AI đã chạy rồi lỗi thì KHÔNG hoàn", async () => {
    const { tryReserveChapterWrite, withChapterWriteSlot } = await import("./chapter-write-quota");
    const { markChapterWriteAiStarted } = await import("./chapter-write-scope");
    const slot = (await tryReserveChapterWrite(1))!;
    expect(slot.fresh).toBe(true);
    await expect(withChapterWriteSlot(slot, async () => { markChapterWriteAiStarted(); throw new Error("AI lỗi giữa chừng"); })).rejects.toThrow("AI lỗi giữa chừng");
    expect(await tryReserveChapterWrite(2)).not.toBeNull();
    expect(await tryReserveChapterWrite(3)).toBeNull();
  });

  it("hoàn suất của lượt giữ mới không gỡ chương mà lượt khác đang dùng chung", async () => {
    const { tryReserveChapterWrite, refundChapterWrite } = await import("./chapter-write-quota");
    const owner = (await tryReserveChapterWrite(1))!;
    const sharer = await tryReserveChapterWrite(1);
    expect(sharer?.fresh).toBe(false);
    await refundChapterWrite(owner);
    expect(await tryReserveChapterWrite(2)).not.toBeNull();
    expect(await tryReserveChapterWrite(3)).toBeNull();
  });

  it("chương đã giữ hôm nay thì không bị chặn lúc lên dàn ý dù đã đủ trần", async () => {
    const { tryReserveChapterWrite, chapterWritesRemain } = await import("./chapter-write-quota");
    await tryReserveChapterWrite(1);
    await tryReserveChapterWrite(2);
    expect(await chapterWritesRemain([5, 6])).toBe(false);
    expect(await chapterWritesRemain([2, 6])).toBe(true);
  });

  it("không DATABASE_URL: hoàn suất giữ được 1 chỗ cho chương khác", async () => {
    const { tryReserveChapterWrite, refundChapterWrite } = await import("./chapter-write-quota");
    const first = (await tryReserveChapterWrite(1, NOON_VN))!;
    await tryReserveChapterWrite(2, NOON_VN);
    expect(await tryReserveChapterWrite(3, NOON_VN)).toBeNull();
    await refundChapterWrite(first);
    expect(await tryReserveChapterWrite(3, NOON_VN)).not.toBeNull();
  });
});

describe("TOKEN-METER trần ghi đè và lỗi DB", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://fake";
  });

  it("AC-5 override 0 hoặc số âm dừng hẳn; số hợp lệ nâng trần; sai kiểu về mặc định", async () => {
    const { readChapterWriteLimit, tryReserveChapterWrite } = await import("./chapter-write-quota");
    dbState.limitRow = { value: { limit: 0 } };
    expect(await readChapterWriteLimit()).toBe(0);
    expect(await tryReserveChapterWrite(1, NOON_VN)).toBeNull();
    dbState.limitRow = { value: { limit: -3 } };
    expect(await readChapterWriteLimit()).toBe(0);
    dbState.limitRow = { value: { limit: 5 } };
    expect(await readChapterWriteLimit()).toBe(5);
    for (const bad of [{ limit: "x" }, { limit: 1.5 }, {}, null]) {
      dbState.limitRow = { value: bad };
      expect(await readChapterWriteLimit()).toBe(2);
    }
  });

  it("DB lỗi khi giữ suất thì coi như hết suất, không ném", async () => {
    dbState.selectError = new Error("DB sập");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { tryReserveChapterWrite, chapterWritesRemain } = await import("./chapter-write-quota");
    expect(await tryReserveChapterWrite(1, NOON_VN)).toBeNull();
    expect(await chapterWritesRemain()).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("bộ đếm hỏng thì cảnh báo và coi như đã đủ suất", async () => {
    dbState.dayRow = { value: { count: "abc" } };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { chapterWritesRemain } = await import("./chapter-write-quota");
    expect(await chapterWritesRemain()).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("hỏng"));
    warn.mockRestore();
  });

  it("lỗi hoàn suất chỉ ghi log, không ném", async () => {
    dbState.updateError = new Error("DB sập");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { refundChapterWrite } = await import("./chapter-write-quota");
    await expect(refundChapterWrite({ dayKey: "chapter_writes:2026-12-16", chapterId: 1, fresh: true, aiStarted: false })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
