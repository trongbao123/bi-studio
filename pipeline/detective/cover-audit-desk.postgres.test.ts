import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { CoverAuditOutcome } from "@/lib/detective/CoverAuditOutcome.enum";
import { pendingCovers, replaceCover, saveAuditMark } from "./cover-audit-desk";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `detective_cover_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP cover-audit-desk.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ db: () => fake.db }));

const TITLE = "Xác chết tự lên giường";
const META = { title: TITLE, description: "Mô tả", ownerCopyApprovedAt: "2027-01-01T00:00:00.000Z" };
const ASSETS = { "long.mp4": 11, "thumbnail.jpg": 12 };
const MARK = { fingerprint: "dau", outcome: CoverAuditOutcome.Replaced, attempts: 0, thumbnailId: 200 };

let client: ReturnType<typeof postgres>;
let videoId = 0;
const readVideo = async () => {
  const [row] = await client`select * from videos where id = ${videoId}`;

  return row;
};
const createVideo = async ({ status = "awaiting_approval", channel = "trinh-tham" } = {}) => {
  const genre = channel === "trinh-tham" ? "Trinh thám" : "Chuyện đời";
  const [owner] = await client`insert into series (title, genre, channel, premise, bible) values ('Bộ', ${genre}, ${channel}, '', '') returning id`;
  const [chapter] = await client`insert into chapters (series_id, number, title, outline, content, status) values (${owner.id}, 1, 'Tập 1', '', 'Một câu.', 'approved'::chapter_status) returning id`;
  const [video] = await client`insert into videos (chapter_id, status, meta, assets) values (${chapter.id}, ${status}, ${client.json(META)}, ${client.json(ASSETS)}) returning id`;
  videoId = video.id;
};
const replace = () => replaceCover({ videoId, thumbnailId: 12, title: TITLE, assetId: 200, mark: MARK });

describe.skipIf(!TEST_DATABASE_URL)("đổi bìa tập trinh thám trên Postgres thật", () => {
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
    await createVideo();
  });

  it("AC-1 [YC-1] chỉ lấy tập trinh thám đang chờ duyệt, chưa lên YouTube", async () => {
    await createVideo({ channel: "chuyen-doi" });
    await createVideo({ status: "queued" });
    await createVideo();
    await client`update videos set youtube_video_id = 'yt1' where id = ${videoId}`;
    await createVideo();
    await client`update videos set upload_status = 'uploading' where id = ${videoId}`;
    await createVideo();
    await client`update videos set upload_status = 'scheduled' where id = ${videoId}`;
    await createVideo();

    const pending = await pendingCovers();

    expect(pending.map((episode) => episode.videoId)).toContain(videoId);
    expect(pending).toHaveLength(2);
    expect(pending.at(-1)).toMatchObject({ title: TITLE, thumbnailId: 12 });
  });

  it("AC-4 AC-7 [YC-1] [YC-3] đổi bìa ghi id mới, bỏ khoá bìa cũ, giữ chữ đã duyệt", async () => {
    expect(await replace()).toBe(true);

    const row = await readVideo();
    expect(row.assets).toEqual({ "long.mp4": 11, "thumbnail.jpg": 200 });
    expect(row.meta).toEqual({ ...META, coverAudit: MARK });
  });

  it.each([
    ["đã được duyệt", () => client`update videos set status = 'ready' where id = ${videoId}`],
    ["đã có youtube id", () => client`update videos set youtube_video_id = 'yt1' where id = ${videoId}`],
    ["đang tải lên", () => client`update videos set upload_status = 'uploading' where id = ${videoId}`],
    ["đã lên lịch", () => client`update videos set upload_status = 'scheduled' where id = ${videoId}`],
    ["đổi tiêu đề", () => client`update videos set meta = meta || '{"title":"Khác"}'::jsonb where id = ${videoId}`],
    ["đổi ảnh bìa", () => client`update videos set assets = assets || '{"thumbnail.jpg":999999}'::jsonb where id = ${videoId}`],
  ])("AC-4 [YC-1] video %s giữa chừng thì không ghi gì", async (_, change) => {
    await change();
    const before = await readVideo();

    expect(await replace()).toBe(false);
    expect(await readVideo()).toEqual(before);
  });

  it("AC-4 [YC-1] ghi dấu soát không đè phần còn lại của meta và không đụng video đã duyệt", async () => {
    await saveAuditMark({ videoId, mark: MARK });
    expect((await readVideo()).meta).toEqual({ ...META, coverAudit: MARK });

    await client`update videos set status = 'ready' where id = ${videoId}`;
    await saveAuditMark({ videoId, mark: { ...MARK, fingerprint: "muộn" } });

    expect((await readVideo()).meta.coverAudit).toEqual(MARK);
  });
});
