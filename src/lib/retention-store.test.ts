import { beforeEach, describe, expect, it, vi } from "vitest";

const { insertValues, onConflict, storedRows } = vi.hoisted(() => ({
  insertValues: vi.fn(),
  onConflict: vi.fn(),
  storedRows: [] as unknown[],
}));

/** Chuỗi gọi kiểu drizzle (.from().where()) — `then` trả `rows`. */
function chain(rows: unknown[]) {
  const self = { from: () => self, where: () => self, then: (resolve: (rows: unknown[]) => void) => resolve(rows) };
  return self;
}

vi.mock("@/db", () => ({
  db: () => ({
    select: () => chain(storedRows),
    insert: () => ({
      values: (value: unknown) => {
        insertValues(value);
        return { onConflictDoUpdate: async (args: unknown) => onConflict(args) };
      },
    }),
  }),
}));

import { durationForYoutubeId, readRetentionCurve, retentionKey, saveRetentionCurve } from "./retention-store";

describe("durationForYoutubeId (VIEW-ENGINE AC-7, case 16)", () => {
  it("case 16: hai bản ghi cùng id YouTube, một null một 4654 → lấy 4654", () => {
    const rows = [{ id: "abc", durationSec: null }, { id: "abc", durationSec: 4654 }];
    expect(durationForYoutubeId(rows, "abc")).toBe(4654);
  });

  it("case 16: thứ tự ngược (có số rồi mới tới null) vẫn ra 4654", () => {
    const rows = [{ id: "abc", durationSec: 4654 }, { id: "abc", durationSec: null }];
    expect(durationForYoutubeId(rows, "abc")).toBe(4654);
  });

  it("mọi bản ghi đều null thì trả null", () => {
    expect(durationForYoutubeId([{ id: "abc", durationSec: null }], "abc")).toBe(null);
  });

  it("bản ghi của id khác không bị lẫn vào", () => {
    const rows = [{ id: "khác", durationSec: 100 }, { id: "abc", durationSec: null }, { id: null, durationSec: 999 }];
    expect(durationForYoutubeId(rows, "abc")).toBe(null);
  });

  it("không có bản ghi nào thì trả null", () => {
    expect(durationForYoutubeId([], "abc")).toBe(null);
  });
});

describe("retentionKey (VIEW-ENGINE AC-7)", () => {
  it("khoá theo id YouTube nên các bản ghi videos trùng tự gộp", () => {
    expect(retentionKey("chuyen-doi", "5EYrCHfodR4")).toBe("yt_retention:chuyen-doi:5EYrCHfodR4");
  });

  it("khác kênh thì khác khoá", () => {
    expect(retentionKey("lich-su", "x")).not.toBe(retentionKey("chuyen-doi", "x"));
  });
});

describe("saveRetentionCurve / readRetentionCurve (VIEW-ENGINE AC-7)", () => {
  const record = { curve: [{ ratio: 0, watch: 1, relative: 1 }, { ratio: 0.5, watch: 0.3, relative: 0.8 }], durationSec: 4654, at: 1_000 };

  beforeEach(() => {
    insertValues.mockReset();
    onConflict.mockReset();
    storedRows.length = 0;
  });

  it("lưu vào app_settings dưới khoá yt_retention:<kênh>:<id> và upsert khi trùng khoá", async () => {
    await saveRetentionCurve("chuyen-doi", "5EYrCHfodR4", record);
    expect(insertValues).toHaveBeenCalledWith(expect.objectContaining({ key: "yt_retention:chuyen-doi:5EYrCHfodR4", value: record }));
    expect(onConflict).toHaveBeenCalledTimes(1);
  });

  it("đọc lại bản đã lưu", async () => {
    storedRows.push({ value: record });
    expect(await readRetentionCurve("chuyen-doi", "5EYrCHfodR4")).toEqual(record);
  });

  it("chưa có bản lưu thì trả null", async () => {
    expect(await readRetentionCurve("chuyen-doi", "chưa-có")).toBeNull();
  });

  it("bản ghi sai hình (thiếu curve / curve không phải mảng / thiếu durationSec) thì trả null, không ném", async () => {
    for (const value of [{}, { durationSec: 100, at: 1 }, { curve: "x", durationSec: 100, at: 1 }, { curve: [], at: 1 }, "hỏng", 5]) {
      storedRows.length = 0;
      storedRows.push({ value });
      expect(await readRetentionCurve("chuyen-doi", "x")).toBeNull();
    }
  });
});
