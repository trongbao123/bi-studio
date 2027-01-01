import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { BOOKS } from "./book-shelf";
import { loadDrafts, saveDraft, storeEpisode, strandedVideos, writerBlock } from "./writer-desk";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `detective_writer_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP writer-desk.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ db: () => fake.db }));

const [book] = BOOKS;
const EPISODE = { book, title: "Tập thử", content: "# 1. MỞ ĐẦU\nMột câu." };
let client: ReturnType<typeof postgres>;
let seriesId = 0;

const addVideo = async (status: string, { channel = "trinh-tham", age = "2 hours" } = {}) => {
  const [owner] = channel === "trinh-tham" ? [{ id: seriesId }]
    : await client`insert into series (title, genre, channel, premise, bible) values ('Khác', 'Chuyện đời', ${channel}, '', '') returning id`;
  const [chapter] = await client`insert into chapters (series_id, number, title, outline, status) select ${owner.id}, coalesce(max(number), 0) + 1, 't', 'o', 'approved' from chapters where series_id = ${owner.id} returning id`;
  const [video] = await client`insert into videos (chapter_id, status, updated_at) values (${chapter.id}, ${status}, now() - ${age}::interval) returning id`;

  return Number(video.id);
};

describe.skipIf(!TEST_DATABASE_URL)("bàn viết trên Postgres thật", () => {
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
    await client`truncate series, chapters, videos, app_settings restart identity cascade`;
    const [owner] = await client`insert into series (title, genre, channel, premise, bible, autopilot) values ('Trinh thám', 'Trinh thám', 'trinh-tham', '', '', true) returning id`;
    seriesId = Number(owner.id);
  });

  it("AC-2: kênh tắt hoặc kho đủ 2 tập chưa đăng thì không viết", async () => {
    expect(await writerBlock()).toBeNull();

    await addVideo("awaiting_approval");
    await addVideo("published");
    expect(await writerBlock()).toBeNull();

    await addVideo("failed");
    expect(await writerBlock()).toContain("2 tập");

    await client`truncate chapters, videos cascade`;
    await client`update series set autopilot = false`;
    expect(await writerBlock()).toContain("tạm dừng");
  });

  it("AC-1, AC-6: cất một chương đã duyệt và một video chờ dựng, không đăng gì", async () => {
    await addVideo("published");
    const videoId = await storeEpisode(EPISODE);
    const [row] = await client`select v.status, v.upload_status, v.youtube_video_id, v.visual_format, c.status chapter_status, c.number, c.content, c.outline from videos v join chapters c on c.id = v.chapter_id where v.id = ${videoId}`;

    expect(row).toMatchObject({ status: "queued", upload_status: "none", youtube_video_id: null, visual_format: "SCENES", chapter_status: "approved", number: 2, content: EPISODE.content });
    expect(row.outline).toContain(book.author);
    expect((await loadDrafts())[book.key]).toMatchObject({ chapterId: expect.any(Number), failures: 0 });
  });

  it("hai lượt cùng cất một sách thì chỉ ra một chương", async () => {
    const results = await Promise.allSettled([storeEpisode(EPISODE), storeEpisode(EPISODE)]);
    const [{ count }] = await client`select count(*)::int count from chapters`;

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(count).toBe(1);
  });

  it("AC-4: bản viết dở còn nguyên sau khi cất", async () => {
    const draft = { failures: 1, sections: [{ tieuDe: "MỞ ĐẦU", loi: "Một câu." }] };
    await saveDraft(book.key, { failures: 0, sections: [] });
    await saveDraft(book.key, draft);

    expect((await loadDrafts())[book.key]).toEqual(draft);
  });

  it("AC-5: chỉ gọi lại video trinh thám chờ lâu mà chưa máy nào nhận", async () => {
    const stranded = await addVideo("queued");
    await addVideo("queued", { age: "1 minute" });
    await addVideo("queued", { channel: "chuyen-doi" });
    await addVideo("awaiting_approval");
    const released = await addVideo("queued");
    await client`update videos set run_url = 'https://github.com/x/y/actions/runs/1' where id = ${released}`;

    expect(await strandedVideos()).toEqual([stranded, released]);
  });
});
