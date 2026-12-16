import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

/** Biến riêng (KHÔNG phải DATABASE_URL) trỏ Postgres tạm ở localhost; suite chỉ tạo và xoá schema ngẫu nhiên của chính nó. */
const TEST_DATABASE_URL = process.env.CHAPTER_WRITE_TEST_DATABASE_URL;
/** Schema riêng của lượt chạy này, để không đụng bảng `app_settings` của DB nào khác. */
const TEST_SCHEMA = `tm_chapter_write_${Math.random().toString(36).slice(2, 10)}`;
/** DATABASE_URL gốc, khôi phục sau suite. */
const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
if (!TEST_DATABASE_URL) {
  console.info("SKIP chapter-write-quota.postgres.test: đặt CHAPTER_WRITE_TEST_DATABASE_URL trỏ Postgres tạm ở localhost để chạy SQL giữ/hoàn suất thật.");
}
/** Kết nối giao cho `db()` giả — SQL chạy thật trên Postgres. */
const database = vi.hoisted(() => ({ current: vi.fn() }));
vi.mock("@/db", () => ({ db: database.current }));

/** Pool riêng cho phép nhiều câu upsert chạy chồng nhau thật. */
let client: ReturnType<typeof postgres>;
const NOON_VN = new Date("2026-12-16T05:00:00Z");

/** Số suất và danh sách chương đang lưu của một ngày. */
async function readDay(day: string) {
  const [row] = await client`select value from app_settings where key = ${`chapter_writes:${day}`}`;

  return row?.value as { count: number; chapters: number[] } | undefined;
}

describe.skipIf(!TEST_DATABASE_URL)("TOKEN-METER SQL giữ/hoàn suất trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(TEST_DATABASE_URL!);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(TEST_DATABASE_URL!, { max: 1, prepare: false });
    await admin.unsafe(`create schema ${TEST_SCHEMA}`);
    await admin.end();
    client = postgres(TEST_DATABASE_URL!, { max: 12, prepare: false, connection: { search_path: TEST_SCHEMA } });
    await client`create table app_settings (key text primary key, value jsonb not null, updated_at timestamp not null default now())`;
    database.current.mockReturnValue(drizzle(client, { schema }));
  }, 60_000);

  afterAll(async () => {
    await client?.unsafe(`drop schema ${TEST_SCHEMA} cascade`);
    await client?.end();
    if (ORIGINAL_DATABASE_URL === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = ORIGINAL_DATABASE_URL;
  });

  beforeEach(async () => {
    await client`delete from app_settings`;
    process.env.DATABASE_URL = "postgres://real";
    vi.resetModules();
  });

  it("AC-1 chương thứ 3 bị từ chối; `<` đổi thành `<=` sẽ cho lọt chương thứ 3", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    expect(await tryReserveChapterWrite(1, NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(2, NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(3, NOON_VN)).toBeNull();
    expect(await readDay("2026-12-16")).toEqual({ count: 2, chapters: [1, 2] });
  });

  it("cùng chương 2 lần chỉ tốn 1 suất; chương đã giữ vẫn viết tiếp khi đã đủ trần", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const first = await tryReserveChapterWrite(1, NOON_VN);
    const again = await tryReserveChapterWrite(1, NOON_VN);
    expect([first?.fresh, again?.fresh]).toEqual([true, false]);
    await tryReserveChapterWrite(2, NOON_VN);
    expect((await tryReserveChapterWrite(1, NOON_VN))?.fresh).toBe(false);
    expect(await readDay("2026-12-16")).toMatchObject({ count: 2, chapters: [1, 2] });
  });

  it("AC-2 10 tiến trình giữ suất song song cho 10 chương khác nhau: đúng 2 thắng", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => tryReserveChapterWrite(100 + i, NOON_VN)));
    expect(results.filter(Boolean)).toHaveLength(2);
    expect((await readDay("2026-12-16"))?.count).toBe(2);
  });

  it("10 tiến trình cùng giữ MỘT chương: chỉ 1 suất bị tính", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    const results = await Promise.all(Array.from({ length: 10 }, () => tryReserveChapterWrite(5, NOON_VN)));
    expect(results.filter((slot) => slot?.fresh)).toHaveLength(1);
    expect((await readDay("2026-12-16"))?.count).toBe(1);
  });

  it("AC-4 hoàn đúng khoá ngày đã giữ, gỡ id chương, chương khác giữ chỗ được; hoàn hai lần không âm", async () => {
    const { tryReserveChapterWrite, refundChapterWrite } = await import("./chapter-write-quota");
    const slot = (await tryReserveChapterWrite(1, new Date("2026-12-16T16:59:00Z")))!;
    await tryReserveChapterWrite(2, new Date("2026-12-16T16:59:00Z"));
    await refundChapterWrite(slot);
    await refundChapterWrite(slot);
    expect(await readDay("2026-12-16")).toEqual({ count: 1, chapters: [2] });
    expect(await tryReserveChapterWrite(3, new Date("2026-12-16T17:00:00Z"))).not.toBeNull();
    expect(await readDay("2026-12-17")).toEqual({ count: 1, chapters: [3] });
  });

  it("AC-5 override 0 dừng hẳn và không ghi bộ đếm; override 3 nâng trần", async () => {
    const { tryReserveChapterWrite } = await import("./chapter-write-quota");
    await client`insert into app_settings (key, value) values ('chapter_writes_per_day', '{"limit":0}')`;
    expect(await tryReserveChapterWrite(1, NOON_VN)).toBeNull();
    expect(await readDay("2026-12-16")).toBeUndefined();
    await client`update app_settings set value='{"limit":3}' where key='chapter_writes_per_day'`;
    for (const id of [1, 2, 3]) expect(await tryReserveChapterWrite(id, NOON_VN)).not.toBeNull();
    expect(await tryReserveChapterWrite(4, NOON_VN)).toBeNull();
  });

  it("hoàn suất của lượt giữ mới không gỡ chương mà lượt khác đang dùng chung (ghim)", async () => {
    const { tryReserveChapterWrite, refundChapterWrite } = await import("./chapter-write-quota");
    const owner = (await tryReserveChapterWrite(1, NOON_VN))!;
    const sharer = await tryReserveChapterWrite(1, NOON_VN);
    expect(sharer?.fresh).toBe(false);
    await refundChapterWrite(owner);
    const day = await readDay("2026-12-16");
    expect(day?.count).toBe(1);
    expect(day?.chapters).toEqual([1]);
  });
});
