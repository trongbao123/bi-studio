import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { importDetectiveVideo } from "./detective-import";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `detective_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP detective-import.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ db: () => fake.db }));

const manifest = {
  release: "ve2d-sherlock-1", title: "Người chị chết trong phòng khóa kín", outline: "Hai vụ", content: "Lời kể",
  description: "Nhạc: Kevin MacLeod (CC BY 4.0).", tags: ["truyện trinh thám"], durationSec: 3769,
};
const assetsOf = (id: number) => ({ "long.mp4": id, "thumbnail.jpg": id + 1 });

let client: ReturnType<typeof postgres>;
const countRows = async () => {
  const [row] = await client`select (select count(*)::int from series) as series, (select count(*)::int from chapters) as chapters, (select count(*)::int from videos) as videos`;

  return { ...row };
};

describe.skipIf(!TEST_DATABASE_URL)("nhập video trinh thám trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(ADMIN_URL);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`create database ${TEST_DATABASE}`);
    await admin.end();
    address.pathname = `/${TEST_DATABASE}`;
    client = postgres(address.href, { max: 4, prepare: false, onnotice: () => undefined });
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    for (const { tag } of journal.entries) {
      const migration = await readFile(`drizzle/${tag}.sql`, "utf8");
      for (const statement of migration.split("--> statement-breakpoint").filter((part) => part.trim())) {
        await client.unsafe(statement);
      }
    }
    fake.db = drizzle(client, { schema });
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`drop database ${TEST_DATABASE} with (force)`);
    await admin.end();
  });

  beforeEach(async () => {
    await client`delete from series`;
  });

  it("AC-3: tạo bộ tắt hết tự chạy, chương đã duyệt và video chờ duyệt", async () => {
    const { videoId } = await importDetectiveVideo({ manifest, assets: assetsOf(11) });
    const [row] = await client`select v.status, v.assets, v.upload_status, c.status as chapter_status, s.channel, s.autopilot, s.auto_approve, s.make_short, s.auto_publish
      from videos v join chapters c on c.id = v.chapter_id join series s on s.id = c.series_id where v.id = ${videoId}`;
    expect(row).toEqual({
      status: "awaiting_approval", assets: assetsOf(11), upload_status: "none", chapter_status: "approved", channel: "trinh-tham",
      autopilot: false, auto_approve: false, make_short: false, auto_publish: false,
    });
  });

  it("video sau dùng lại bộ cũ và đánh số chương kế tiếp", async () => {
    const first = await importDetectiveVideo({ manifest, assets: assetsOf(11) });
    const second = await importDetectiveVideo({ manifest, assets: assetsOf(21) });
    const numbers = await client`select number from chapters order by number`;
    expect(second.seriesId).toBe(first.seriesId);
    expect(numbers.map(({ number }) => number)).toEqual([1, 2]);
  });

  it("AC-4: nhập lại cùng bản dựng thì báo lỗi, không thêm hàng nào", async () => {
    const { videoId } = await importDetectiveVideo({ manifest, assets: assetsOf(11) });
    await expect(importDetectiveVideo({ manifest, assets: assetsOf(11) })).rejects.toThrow(`#${videoId}`);
    expect(await countRows()).toEqual({ series: 1, chapters: 1, videos: 1 });
  });

  it("AC-4: hai lượt nhập cùng lúc chỉ một lượt ghi được", async () => {
    const attempts = [1, 2].map(() => importDetectiveVideo({ manifest, assets: assetsOf(11) }));
    const settled = await Promise.allSettled(attempts);
    expect(settled.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await countRows()).toEqual({ series: 1, chapters: 1, videos: 1 });
  });

  it("AC-4: lỗi ở bước ghi video thì không để lại bộ hay chương", async () => {
    const oversized = { ...manifest, durationSec: 2 ** 40 };
    await expect(importDetectiveVideo({ manifest: oversized, assets: assetsOf(11) })).rejects.toThrow();
    expect(await countRows()).toEqual({ series: 0, chapters: 0, videos: 0 });
  });
});
