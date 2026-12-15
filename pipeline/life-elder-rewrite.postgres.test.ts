import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { queueVideo } from "@/lib/story/videos";
import { reserveVideoPublish } from "@/lib/studio-publish";
import { generateLifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { listLifeElderRewriteQueue, rewriteLifeElderQueue } from "./life-elder-rewrite";
import { reserveLifeElderRewrite, stageLifeElderRewriteQueue } from "./life-elder-rewrite-store";

/** Only a disposable localhost database is accepted for this destructive integration suite. */
const TEST_DATABASE_URL = process.env.LIFE_ELDER_TEST_DATABASE_URL;
/** Connection factory is replaced without mocking PostgreSQL concurrency or transactions. */
const database = vi.hoisted(() => ({ current: vi.fn() }));
vi.mock("@/db", () => ({ db: database.current }));
vi.mock("@/lib/story/life-elder-candidate", () => ({ generateLifeElderCandidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: vi.fn(async () => ({ pass: 80 })) }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: vi.fn(async () => true) }));
vi.mock("@/lib/notify", () => ({ notify: vi.fn(), WEB_URL: "http://localhost" }));

/** Independent database pool permits real overlapping row locks and transactions. */
let client: ReturnType<typeof postgres>;
/** Actual Drizzle connection with the production schema. */
let connection: ReturnType<typeof drizzle<typeof schema>>;
/** Saved generator source proves stage persisted every hold before AI starts. */
const sourceInputs: number[] = [];

/** Create one source chapter with its old rendered assets intact. */
async function seedChapter(input: { number: number; status?: "queued" | "held" | "ready"; overrides?: Record<string, unknown> }) {
  const [owner] = await connection.select().from(series);
  const [chapter] = await connection.insert(chapters).values({ seriesId: owner.id, number: input.number, title: `Truyện cũ ${input.number}`, outline: "Con dâu đòi sổ đỏ", content: "Nội dung cũ bất biến", summary: "Tóm tắt cũ", status: "approved" }).returning();
  const [video] = await connection.insert(videos).values({ chapterId: chapter.id, status: input.status ?? "queued", assets: { "long.mp4": 301 }, progress: { steps: { tts: { state: "done" } } }, ...input.overrides }).returning();
  return { chapter, video };
}

/** Read complete persisted state to prove dry-run performs no writes. */
async function readDatabaseState() {
  const result = await client`select jsonb_build_object('chapters',(select jsonb_agg(t order by id) from chapters t),'videos',(select jsonb_agg(t order by id) from videos t),'series',(select jsonb_agg(t order by id) from series t),'settings',(select jsonb_agg(t order by key) from app_settings t),'attempts',(select jsonb_agg(t order by rewrite_date,slot) from life_elder_rewrite_attempts t),'queue',(select jsonb_agg(t order by chapter_id) from life_elder_rewrites t)) as state`;
  return result[0].state;
}

describe.skipIf(!TEST_DATABASE_URL)("AC-5 real PostgreSQL elder rewrite queue", () => {
  beforeAll(async () => {
    const address = new URL(TEST_DATABASE_URL!);
    expect(["localhost", "127.0.0.1"]).toContain(address.hostname);
    expect(address.pathname).toBe("/life_elder_rewrite_test");
    client = postgres(TEST_DATABASE_URL!, { max: 10, prepare: false });
    connection = drizzle(client, { schema });
    database.current.mockReturnValue(connection);
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8"));
    for (const entry of journal.entries) {
      const migration = await readFile(`drizzle/${entry.tag}.sql`, "utf8");
      const statements = migration.split("--> statement-breakpoint");
      for (const statement of statements) {
        if (statement.trim()) {
          await client.unsafe(statement);
        }
      }
    }
  });

  beforeEach(async () => {
    await client`truncate life_elder_rewrite_attempts, life_elder_rewrites, app_settings, videos, chapters, series restart identity cascade`;
    await connection.insert(series).values({ title: "Truyện đời", genre: "Chuyện đời", premise: "Gia đình", bible: "", autoPublish: true });
    sourceInputs.length = 0;
    vi.mocked(generateLifeElderCandidate).mockReset();
    vi.mocked(generateLifeElderCandidate).mockImplementation(async ({ chapter }) => {
      sourceInputs.push(chapter.id);
      const held = await connection.select().from(videos);
      expect(held.every(video => video.status === "held" && video.meta?.slimRewriting === true)).toBe(true);
      return { profile: { age: 68, gender: "female", topicGroup: "inheritance_conflict" }, title: "68 Tuổi, Con Đòi Nhà, Tôi Giữ Sổ Đỏ", outline: "Đề cương mới", storyBible: null, content: "Tôi 68 tuổi giữ sổ đỏ trước con dâu.", summary: "Tóm tắt mới", openingGate: null, openingStyle: "CLOCK", description: "Mô tả mới", words: 11000, warning: null } as never;
    });
  });

  afterAll(async () => {
    await client?.end();
  });

  it("AC-5 dry-run lists stable IDs/title/topic and preserves every byte of persisted state", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    const before = await readDatabaseState();
    const listed = await listLifeElderRewriteQueue();
    expect(listed).toEqual([expect.objectContaining({ videoId: source.video.id, chapterId: source.chapter.id, title: source.chapter.title, topicGroup: expect.any(String) })]);
    expect(await readDatabaseState()).toEqual(before);
    expect(generateLifeElderCandidate).not.toHaveBeenCalled();
  });

  it("AC-5 excludes chapters with published siblings, upload reservations or scheduled uploads", async () => {
    const published = await seedChapter({ number: 1 });
    await connection.insert(videos).values({ chapterId: published.chapter.id, status: "published", youtubeVideoId: "published-sibling" });
    await seedChapter({ number: 2, status: "ready", overrides: { uploadStatus: "uploading" } });
    await seedChapter({ number: 3, status: "ready", overrides: { uploadStatus: "scheduled" } });
    const allowed = await seedChapter({ number: 4, status: "held" });
    expect(await listLifeElderRewriteQueue()).toEqual([expect.objectContaining({ chapterId: allowed.chapter.id })]);
  });

  it("AC-5 stages all queued/held/ready sources and immutable full backups before AI, then keeps owner approval", async () => {
    const sources = await Promise.all([seedChapter({ number: 1 }), seedChapter({ number: 2, status: "held" }), seedChapter({ number: 3, status: "ready" })]);
    await rewriteLifeElderQueue();
    expect(sourceInputs).toHaveLength(2);
    const savedVideos = await connection.select().from(videos);
    expect(savedVideos).toHaveLength(3);
    expect(savedVideos.every(video => video.status === "held" && video.meta?.slimRewriting === true)).toBe(true);
    const savedChapters = await connection.select().from(chapters);
    expect(savedChapters.every(chapter => chapter.status === "draft")).toBe(true);
    const backups = await connection.select().from(appSettings);
    for (const source of sources) {
      const backup = backups.find(item => item.key === `life_elder_rewrite_backup:${source.chapter.id}`);
      expect(backup?.value).toMatchObject({ chapter: { content: source.chapter.content }, videos: [expect.objectContaining({ assets: source.video.assets, progress: source.video.progress })] });
    }
    const frozen = structuredClone(backups);
    await rewriteLifeElderQueue();
    expect(await connection.select().from(appSettings)).toEqual(frozen);
    expect(sourceInputs).toHaveLength(2);
    expect((await connection.select().from(series))[0].autoPublish).toBe(false);
  });

  it("AC-5 overlapping independent transactions consume exactly two durable VN-day slots", async () => {
    for (let number = 1; number <= 6; number++) {
      await seedChapter({ number });
    }
    await Promise.all([rewriteLifeElderQueue(), rewriteLifeElderQueue(), rewriteLifeElderQueue()]);
    expect(sourceInputs).toHaveLength(2);
    expect(new Set(sourceInputs).size).toBe(2);
    const attempts = await client`select *, (now() at time zone 'Asia/Ho_Chi_Minh')::date::text as today from life_elder_rewrite_attempts order by slot`;
    expect(attempts).toHaveLength(2);
    expect(attempts.map(attempt => attempt.slot)).toEqual([1, 2]);
    expect(attempts.every(attempt => String(attempt.rewrite_date) === attempt.today)).toBe(true);
    await expect(client`insert into life_elder_rewrite_attempts (rewrite_date,slot,chapter_id) values (current_date,3,1)`).rejects.toThrow();
  });

  it("AC-5 AI failure leaves source content/assets intact, hold persists and consumed slots never refund", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    vi.mocked(generateLifeElderCandidate).mockRejectedValue(new Error("AI quota exhausted"));
    await rewriteLifeElderQueue();
    await rewriteLifeElderQueue();
    await rewriteLifeElderQueue();
    expect(generateLifeElderCandidate).toHaveBeenCalledTimes(2);
    const [chapter] = await connection.select().from(chapters);
    const [video] = await connection.select().from(videos);
    expect(chapter.content).toBe(source.chapter.content);
    expect(video.assets).toEqual(source.video.assets);
    expect(video.meta?.slimRewriting).toBe(true);
    expect(video.status).toBe("held");
  });

  it("AC-5 persisted reservation survives worker loss and tomorrow can retry without restoring obsolete content", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    const reservation = await reserveLifeElderRewrite({});
    expect(reservation).toMatchObject({ chapterId: source.chapter.id });
    await client`update life_elder_rewrite_attempts set rewrite_date = rewrite_date - 1`;
    await client`update life_elder_rewrites set claimed_at = now() - interval '1 day'`;
    await rewriteLifeElderQueue();
    expect(generateLifeElderCandidate).toHaveBeenCalledTimes(1);
    const count = await client`select count(*)::int as count from life_elder_rewrite_attempts`;
    expect(count[0].count).toBe(2);
  });

  it("AC-5 source CAS rejects owner edits made while the candidate is generating", async () => {
    const source = await seedChapter({ number: 1 });
    vi.mocked(generateLifeElderCandidate).mockImplementationOnce(async () => {
      await connection.update(chapters).set({ content: "Bản chủ kênh vừa sửa", updatedAt: new Date() }).where(eq(chapters.id, source.chapter.id));
      return { profile: { age: 68, gender: "female", topicGroup: "inheritance_conflict" }, content: "AI must not overwrite", title: "new", outline: "new", summary: "new", openingGate: null, openingStyle: "CLOCK", storyBible: null, description: "new" } as never;
    });
    await rewriteLifeElderQueue();
    const [saved] = await connection.select().from(chapters).where(eq(chapters.id, source.chapter.id));
    expect(saved.content).toBe("Bản chủ kênh vừa sửa");
    const [held] = await connection.select().from(videos).where(eq(videos.id, source.video.id));
    expect(held.meta?.slimRewriting).toBe(true);
  });

  it("AC-5 scoped legacy request cannot spend a slot or rewrite another requested ID", async () => {
    await seedChapter({ number: 1 });
    const selected = await seedChapter({ number: 2 });
    await rewriteLifeElderQueue({ videoIds: [selected.video.id] });
    expect(sourceInputs).toEqual([selected.chapter.id]);
    const others = await connection.select().from(chapters).where(and(eq(chapters.number, 1)));
    expect(others[0].content).toBe("Nội dung cũ bất biến");
  });

  it("AC-5 upload reservation wins a concurrent race before queue staging", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    const publisher = await client.reserve();
    await publisher`begin`;
    try {
      await publisher`update videos set upload_status = 'uploading' where id = ${source.video.id}`;
      const staging = stageLifeElderRewriteQueue();
      await publisher`commit`;
      await staging;
      const [video] = await connection.select().from(videos).where(eq(videos.id, source.video.id));
      expect(video.uploadStatus).toBe("uploading");
      expect(video.meta?.slimRewriting).not.toBe(true);
      expect(await connection.select().from(appSettings)).toEqual([]);
    } finally {
      publisher.release();
    }
  });

  it("AC-5 staged hold fences uploader even when a stale worker restores ready status", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    await stageLifeElderRewriteQueue();
    await connection.update(videos).set({ status: "ready" }).where(eq(videos.id, source.video.id));
    await expect(reserveVideoPublish({ videoId: source.video.id })).rejects.toThrow();
    const [video] = await connection.select().from(videos).where(eq(videos.id, source.video.id));
    expect(video.uploadStatus).toBe("none");
  });

  it("AC-5 generic queue cannot release a pending hold, even when source was previously approved", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    await expect(queueVideo(source.chapter.id)).rejects.toThrow();
    await expect(queueVideo(source.chapter.id, { ownerApproval: true })).rejects.toThrow();
    expect(await connection.select().from(videos)).toHaveLength(1);
  });

  it("AC-5 completed rewrite releases only on explicit owner approval and clears obsolete render assets then", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    await expect(queueVideo(source.chapter.id)).rejects.toThrow();
    await connection.update(chapters).set({ status: "approved" }).where(eq(chapters.id, source.chapter.id));
    expect(await queueVideo(source.chapter.id, { ownerApproval: true })).toBe(source.video.id);
    const [video] = await connection.select().from(videos);
    expect(video.status).toBe("queued");
    expect(video.assets).toEqual({});
    expect(video.progress).toEqual({ steps: {} });
    expect(video.meta?.slimRewriting).not.toBe(true);
    expect(await connection.select().from(appSettings)).toHaveLength(1);
  });

});
