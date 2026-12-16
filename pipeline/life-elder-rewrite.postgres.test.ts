import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { openLifeElderTestDatabase } from "../tests/fixtures/life-elder-postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, isNull } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { appSettings, chapters, series, videos, type Video } from "@/db/schema";
import { chapterMainVideo } from "@/lib/story/series-view";
import { LifeElderTopicGroup } from "@/lib/story/enums/LifeElderTopicGroup.enum";
import { queueVideo } from "@/lib/story/videos";
import { reserveVideoPublish } from "@/lib/studio-publish";
import { generateLifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { listLifeElderRewriteQueue, rewriteLifeElderQueue } from "./life-elder-rewrite";
import { markLifeElderRewriteFailure, recoverLifeElderRewrite, reserveLifeElderRewrite, stageLifeElderRewriteQueue } from "./life-elder-rewrite-store";

/** Only a disposable localhost database is accepted for this destructive integration suite. */
const TEST_DATABASE_URL = process.env.LIFE_ELDER_TEST_DATABASE_URL;
/** Connection factory is replaced without mocking PostgreSQL concurrency or transactions. */
const database = vi.hoisted(() => ({ current: vi.fn() }));
vi.mock("@/lib/ai/chapter-write-quota", () => ({ chapterWritesRemain: vi.fn(async () => true), exhaustedMessage: vi.fn(async () => "Hôm nay đã đủ 2 chương, mai viết tiếp."), tryReserveChapterWrite: vi.fn(async (chapterId: number) => ({ dayKey: "test", chapterId, fresh: true, aiStarted: false })), withChapterWriteSlot: (_slot: unknown, run: () => Promise<unknown>) => run() }));
vi.mock("@/db", () => ({ db: database.current }));
vi.mock("@/lib/story/life-elder-candidate", () => ({ generateLifeElderCandidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: vi.fn(async () => ({ pass: 80 })) }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: vi.fn(async () => true) }));
vi.mock("@/lib/notify", () => ({ notify: vi.fn(), WEB_URL: "http://localhost" }));

/** Independent database pool permits real overlapping row locks and transactions. */
let client: ReturnType<typeof postgres>;
let closeFixture: (() => Promise<void>) | undefined;
/** Actual Drizzle connection with the production schema. */
let connection: ReturnType<typeof drizzle<typeof schema>>;
/** Saved generator source proves stage persisted every hold before AI starts. */
const sourceInputs: number[] = [];

/** Create one source chapter with its old rendered assets intact. */
async function seedChapter(input: { number: number; status?: Video["status"]; overrides?: Record<string, unknown> }) {
  const [owner] = await connection.select().from(series);
  const [chapter] = await connection.insert(chapters).values({ seriesId: owner.id, number: input.number, title: `Truyện cũ ${input.number}`, outline: "Con dâu đòi sổ đỏ", content: "Nội dung cũ bất biến", summary: "Tóm tắt cũ", status: "approved" }).returning();
  const [video] = await connection.insert(videos).values({ chapterId: chapter.id, status: input.status ?? "queued", assets: { "long.mp4": 301 }, progress: { steps: { tts: { state: "done", log: [] } } }, ...input.overrides }).returning();
  return { chapter, video };
}

/** Read complete persisted state to prove dry-run performs no writes. */
async function readDatabaseState() {
  const result = await client`select jsonb_build_object('chapters',(select jsonb_agg(t order by id) from chapters t),'videos',(select jsonb_agg(t order by id) from videos t),'series',(select jsonb_agg(t order by id) from series t),'settings',(select jsonb_agg(t order by key) from app_settings t),'attempts',(select jsonb_agg(t order by rewrite_date,slot) from life_elder_rewrite_attempts t),'queue',(select jsonb_agg(t order by chapter_id) from life_elder_rewrites t)) as state`;
  return result[0].state;
}

describe.skipIf(!TEST_DATABASE_URL)("AC-5 real PostgreSQL elder rewrite queue", () => {
  beforeAll(async () => {
    const fixture = await openLifeElderTestDatabase(TEST_DATABASE_URL!);
    client = fixture.client;
    closeFixture = fixture.close;
    connection = drizzle(client, { schema });
    database.current.mockReturnValue(connection);
  }, 120_000);

  beforeEach(async () => {
    await client`truncate life_elder_rewrite_attempts, life_elder_rewrites, app_settings, videos, chapters, series restart identity cascade`;
    await connection.insert(series).values({ title: "Truyện đời", genre: "Chuyện đời", premise: "Gia đình", bible: "", autoPublish: true });
    sourceInputs.length = 0;
    vi.mocked(generateLifeElderCandidate).mockReset();
    vi.mocked(generateLifeElderCandidate).mockImplementation(async ({ chapter }) => {
      sourceInputs.push(chapter.id);
      const held = await connection.select({ status: videos.status, meta: videos.meta }).from(videos)
        .innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(isNull(chapters.elderProfile));
      expect(held.every(video => video.status === "held" && video.meta?.slimRewriting === true)).toBe(true);
      return { profile: { age: 68, gender: "female", topicGroup: "inheritance_conflict" }, title: "68 Tuổi, Con Đòi Nhà, Tôi Giữ Sổ Đỏ", outline: "Đề cương mới", storyBible: null, content: "Tôi 68 tuổi giữ sổ đỏ trước con dâu.", summary: "Tóm tắt mới", openingGate: null, openingStyle: "CLOCK", description: "Mô tả mới", words: 11000, warning: null } as never;
    });
  });

  afterAll(async () => {
    await closeFixture?.();
  });

  it("AC-5 dry-run lists stable IDs/title/topic and preserves every byte of persisted state", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    const before = await readDatabaseState();
    const listed = await listLifeElderRewriteQueue();
    expect(listed).toEqual([expect.objectContaining({ videoId: source.video.id, chapterId: source.chapter.id, title: source.chapter.title, topicGroup: expect.any(String) })]);
    expect(await readDatabaseState()).toEqual(before);
    expect(generateLifeElderCandidate).not.toHaveBeenCalled();
  });

  it("runs the dry-run workflow command with read-only DB access and redacted public output", async () => {
    const source = await seedChapter({ number: 1 });
    const before = await readDatabaseState();
    const execute = promisify(execFile);
    const env = { ...process.env, GITHUB_ACTIONS: "true", DB_URL: TEST_DATABASE_URL!, BI_PROMPTS_FILE: "/missing/fixture-pack.json" };
    await client.begin(async tx => {
      await tx`alter table life_elder_rewrite_attempts rename to fixture_attempts`;
      await tx`alter table life_elder_rewrites rename to fixture_rewrites`;
      await tx`alter table chapters rename column elder_profile to fixture_profile`;
    });
    try {
      const { stdout } = await execute("pnpm", ["-s", "lifeelder:preview", "--dry-run"], { env });
      const report = JSON.parse(stdout.slice(stdout.indexOf("[")));
      expect(report).toEqual([{ videoId: source.video.id, chapterId: source.chapter.id, topicGroup: expect.any(String) }]);
    } finally {
      await client.begin(async tx => {
        await tx`alter table fixture_attempts rename to life_elder_rewrite_attempts`;
        await tx`alter table fixture_rewrites rename to life_elder_rewrites`;
        await tx`alter table chapters rename column fixture_profile to elder_profile`;
      });
    }
    expect(await readDatabaseState()).toEqual(before);
  });

  it("AC-5 dry-run works before migration when elder columns and queue tables do not exist", async () => {
    const source = await seedChapter({ number: 1 });
    const legacy = await client.reserve();
    await legacy`begin`;
    try {
      await legacy`drop table life_elder_rewrite_attempts, life_elder_rewrites`;
      await legacy`alter table chapters drop column elder_profile`;
      const isolated = drizzle(Object.assign(legacy, { options: client.options }), { schema });
      database.current.mockReturnValue(isolated);
      expect(await listLifeElderRewriteQueue()).toEqual([expect.objectContaining({ chapterId: source.chapter.id })]);
    } finally {
      await legacy`rollback`;
      database.current.mockReturnValue(connection);
      legacy.release();
    }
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
    expect(sourceInputs).toHaveLength(1);
    const savedVideos = await connection.select().from(videos);
    expect(savedVideos).toHaveLength(3);
    expect(savedVideos.every(video => video.status === "held" && video.meta?.slimRewriting === true)).toBe(true);
    expect(savedVideos.every(video => video.error?.includes("ngách tuổi già"))).toBe(true);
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
    expect(sourceInputs).toHaveLength(1);
    expect((await connection.select().from(series))[0].autoPublish).toBe(false);
  });

  it("AC-5 existing elder profiles keep their videos while the daily slot goes to a legacy chapter", async () => {
    const fresh = await seedChapter({ number: 1 });
    await client`update chapters set elder_profile='{"age":68,"gender":"female","topicGroup":"inheritance_conflict"}' where id=${fresh.chapter.id}`;
    const first = await seedChapter({ number: 2 });
    await seedChapter({ number: 3 });
    await rewriteLifeElderQueue();
    const attempts = await client`select chapter_id from life_elder_rewrite_attempts order by slot`;
    expect(attempts.map(row => row.chapter_id)).toEqual([first.chapter.id]);
    const [retained] = await connection.select().from(videos).where(eq(videos.id, fresh.video.id));
    expect(retained).toEqual(fresh.video);
  });

  it("AC-5 overlapping independent transactions consume exactly one durable VN-day slot", async () => {
    for (let number = 1; number <= 6; number++) {
      await seedChapter({ number });
    }
    await Promise.all([rewriteLifeElderQueue(), rewriteLifeElderQueue(), rewriteLifeElderQueue()]);
    expect(sourceInputs).toHaveLength(1);
    expect(new Set(sourceInputs).size).toBe(1);
    const attempts = await client`select *, rewrite_date::text as day, (now() at time zone 'Asia/Ho_Chi_Minh')::date::text as today from life_elder_rewrite_attempts order by slot`;
    expect(attempts).toHaveLength(1);
    expect(attempts.map(attempt => attempt.slot)).toEqual([1]);
    expect(attempts.every(attempt => attempt.day === attempt.today)).toBe(true);
    await expect(client`insert into life_elder_rewrite_attempts (rewrite_date,slot,chapter_id) values (current_date,3,999)`).rejects.toMatchObject({ code: "23514" });
    await expect(client`insert into life_elder_rewrite_attempts (rewrite_date,slot,chapter_id) values (current_date,0,999)`).rejects.toMatchObject({ code: "23514" });
  });

  it("AC-6 a historical second slot also spends today's single attempt", async () => {
    await seedChapter({ number: 1 });
    await client`insert into life_elder_rewrite_attempts (rewrite_date,slot,chapter_id)
      values ((now() at time zone 'Asia/Ho_Chi_Minh')::date,2,999)`;
    await rewriteLifeElderQueue();
    expect(generateLifeElderCandidate).not.toHaveBeenCalled();
  });

  it("AC-5 AI failure leaves source content/assets intact, hold persists and consumed slots never refund", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    vi.mocked(generateLifeElderCandidate).mockRejectedValue(new Error("AI quota exhausted"));
    await rewriteLifeElderQueue();
    await rewriteLifeElderQueue();
    await rewriteLifeElderQueue();
    expect(generateLifeElderCandidate).toHaveBeenCalledTimes(1);
    const [chapter] = await connection.select().from(chapters);
    const [video] = await connection.select().from(videos);
    expect(chapter.content).toBe(source.chapter.content);
    expect(video.assets).toEqual(source.video.assets);
    expect(video.meta?.slimRewriting).toBe(true);
    expect(video.status).toBe("held");
  });

  it("AC-5 one failed story exhausts the day and tomorrow retries once", async () => {
    const failed = await seedChapter({ number: 1 });
    await seedChapter({ number: 2 });
    vi.mocked(generateLifeElderCandidate).mockRejectedValueOnce(new Error("quota for first story"));
    const outcome = await rewriteLifeElderQueue();
    expect(outcome.errors).toEqual([expect.objectContaining({ chapterId: failed.chapter.id })]);
    expect(outcome.rewritten).toBe(0);
    const attempts = await client`select chapter_id from life_elder_rewrite_attempts order by slot`;
    expect(attempts.map(attempt => attempt.chapter_id)).toEqual([failed.chapter.id]);
    const pending = await client`select state from life_elder_rewrites where chapter_id=${failed.chapter.id}`;
    expect(pending[0].state).toBe("failed");
    await rewriteLifeElderQueue();
    expect(generateLifeElderCandidate).toHaveBeenCalledTimes(1);
    await client`update life_elder_rewrite_attempts set rewrite_date=rewrite_date-1`;
    await rewriteLifeElderQueue();
    expect(generateLifeElderCandidate).toHaveBeenCalledTimes(2);
  });

  it("AC-1 records each failure on its reserved attempt and fences a late worker after retry", async () => {
    await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    const original = await reserveLifeElderRewrite({});
    expect(original).toBeTruthy();
    const firstFailure = { stage: "outline-doctor", message: "quota", lastDoctorScore: 75 };
    await markLifeElderRewriteFailure(original!, firstFailure);
    expect(await reserveLifeElderRewrite({})).toBeNull();

    await client`update life_elder_rewrite_attempts set rewrite_date=rewrite_date-1`;
    const retry = await reserveLifeElderRewrite({});
    expect(retry?.chapterId).toBe(original!.chapterId);
    const retryFailure = { stage: "story-architect", message: "deadline", lastDoctorScore: null };
    await markLifeElderRewriteFailure(original!, retryFailure);
    const [current] = await client`select state from life_elder_rewrites`;
    expect(current.state).toBe("generating");
    await markLifeElderRewriteFailure(retry!, retryFailure);

    const attempts = await client`select failure from life_elder_rewrite_attempts order by rewrite_date`;
    expect(attempts.map(attempt => attempt.failure)).toEqual([firstFailure, retryFailure]);
  });

  it("AC-5 persisted reservation survives worker loss and tomorrow can retry without restoring obsolete content", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    const execute = promisify(execFile);
    const crashAfterReservation = "const loaded=await import('./pipeline/life-elder-rewrite-store.ts'); const reserve=loaded.reserveLifeElderRewrite??loaded.default.reserveLifeElderRewrite; const claim=await reserve({}); if(!claim) process.exit(74); process.exit(73);";
    await expect(execute(process.execPath, ["--import", "tsx", "--input-type=module", "-e", crashAfterReservation], {
      cwd: process.cwd(), env: { ...process.env, DB_URL: TEST_DATABASE_URL!, DATABASE_URL: "" }, timeout: 15000,
    })).rejects.toMatchObject({ code: 73 });
    const persisted = await client`select chapter_id from life_elder_rewrite_attempts`;
    expect(persisted[0].chapter_id).toBe(source.chapter.id);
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

  it("AC-5 video evidence CAS preserves assets written by a stale render worker", async () => {
    const source = await seedChapter({ number: 1 });
    vi.mocked(generateLifeElderCandidate).mockImplementationOnce(async () => {
      await connection.update(videos).set({ assets: { "long.mp4": 999 } }).where(eq(videos.id, source.video.id));
      return { profile: { age: 68, gender: "female", topicGroup: "inheritance_conflict" }, content: "AI must not replace changed evidence", title: "new", outline: "new", summary: "new", openingGate: null, openingStyle: "CLOCK", storyBible: null, description: "new" } as never;
    });
    const outcome = await rewriteLifeElderQueue();
    expect(outcome.rewritten).toBe(0);
    expect(outcome.errors).toHaveLength(1);
    const [chapter] = await connection.select().from(chapters);
    const [video] = await connection.select().from(videos);
    expect(chapter.content).toBe(source.chapter.content);
    expect(video.assets).toEqual({ "long.mp4": 999 });
    expect(video.meta?.slimRewriting).toBe(true);
    await expect(queueVideo(source.chapter.id, { ownerApproval: true })).rejects.toThrow();
  });

  it("AC-5 scoped legacy request cannot spend a slot or rewrite another requested ID", async () => {
    await seedChapter({ number: 1 });
    const selected = await seedChapter({ number: 2 });
    await rewriteLifeElderQueue({ videoIds: [selected.video.id] });
    expect(sourceInputs).toEqual([selected.chapter.id]);
    const others = await connection.select().from(chapters).where(and(eq(chapters.number, 1)));
    expect(others[0].content).toBe("Nội dung cũ bất biến");
  });

  it("AC-5 nonexistent scoped ID cannot stage or disable another source series", async () => {
    await seedChapter({ number: 1 });
    const before = await readDatabaseState();
    await rewriteLifeElderQueue({ videoIds: [99999] });
    expect(await readDatabaseState()).toEqual(before);
  });

  it("AC-5 a live generation remains exclusive after its claim day changes", async () => {
    const source = await seedChapter({ number: 1 });
    let secondClaim: unknown;
    vi.mocked(generateLifeElderCandidate).mockImplementationOnce(async () => {
      await client`update life_elder_rewrite_attempts set rewrite_date=rewrite_date-1`;
      await client`update life_elder_rewrites set claimed_at=claimed_at-interval '1 day'`;
      secondClaim = await reserveLifeElderRewrite({});
      return { profile: { age: 68, gender: "female", topicGroup: "inheritance_conflict" }, content: "candidate", title: "new", outline: "new", summary: "new", openingGate: null, openingStyle: "CLOCK", storyBible: null, description: "new" } as never;
    });
    await rewriteLifeElderQueue({ videoIds: [source.video.id] });
    expect(secondClaim).toBeNull();
  });

  it("AC-5 an owner edit leaves a durable conflict instead of an unretryable pending job", async () => {
    const source = await seedChapter({ number: 1 });
    vi.mocked(generateLifeElderCandidate).mockImplementationOnce(async () => {
      await connection.update(chapters).set({ content: "owner edit", updatedAt: new Date() }).where(eq(chapters.id, source.chapter.id));
      throw new Error("candidate failed after edit");
    });
    await rewriteLifeElderQueue();
    const [job] = await client`select state from life_elder_rewrites where chapter_id=${source.chapter.id}`;
    expect(job.state).toBe("conflict");
  });

  it("AC-5 never attempted stories precede repeatedly failing older IDs on the next day", async () => {
    const sources = [];
    for (let number = 1; number <= 4; number++) {
      sources.push(await seedChapter({ number }));
    }
    vi.mocked(generateLifeElderCandidate).mockRejectedValue(new Error("Doctor rejects"));
    await rewriteLifeElderQueue();
    await client`update life_elder_rewrite_attempts set rewrite_date=rewrite_date-1`;
    await rewriteLifeElderQueue();
    const attempted = vi.mocked(generateLifeElderCandidate).mock.calls.map(([input]) => input.chapter.id);
    expect(attempted).toEqual(sources.slice(0, 2).map(source => source.chapter.id));
  });

  it("AC-5 explicit current-source recovery adopts owner edits while preserving the original backup", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    const backupBefore = await connection.select().from(appSettings);
    await connection.update(chapters).set({ content: "owner selected source", updatedAt: new Date() }).where(eq(chapters.id, source.chapter.id));
    await client`update life_elder_rewrites set state='conflict' where chapter_id=${source.chapter.id}`;
    await recoverLifeElderRewrite({ chapterId: source.chapter.id, source: "current" });
    await rewriteLifeElderQueue();
    expect(vi.mocked(generateLifeElderCandidate).mock.calls[0][0].chapter.content).toBe("owner selected source");
    expect(await connection.select().from(appSettings)).toEqual(backupBefore);
  });

  it("AC-5 explicit backup recovery restores original content and retains the publication hold", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    await connection.update(chapters).set({ content: "owner edit", updatedAt: new Date() }).where(eq(chapters.id, source.chapter.id));
    await client`update life_elder_rewrites set state='conflict' where chapter_id=${source.chapter.id}`;
    await recoverLifeElderRewrite({ chapterId: source.chapter.id, source: "backup" });
    const [chapter] = await connection.select().from(chapters);
    const [video] = await connection.select().from(videos);
    expect(chapter.content).toBe(source.chapter.content);
    expect(video.assets).toEqual(source.video.assets);
    expect(video.status).toBe("held");
    expect(video.meta?.slimRewriting).toBe(true);
  });

  it("AC-4 slot day is sampled after waiting for the queue lock across Vietnam midnight", async () => {
    await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    await client.unsafe("create schema rewrite_test_clock; create table rewrite_test_clock.clock as select clock_timestamp() as instant; create function rewrite_test_clock.clock_timestamp() returns timestamptz language sql as 'select instant from rewrite_test_clock.clock'");
    const clockPool = postgres(TEST_DATABASE_URL!, { max: 4, prepare: false, connection: { search_path: "rewrite_test_clock,pg_catalog,public" } });
    const blocker = await client.reserve();
    await blocker`begin`;
    await blocker`select pg_advisory_xact_lock(1984121501)`;
    database.current.mockReturnValue(drizzle(clockPool, { schema }));
    const claiming = reserveLifeElderRewrite({});
    try {
      for (let probe = 0; probe < 100; probe++) {
        const waiting = await client`select count(*)::int as count from pg_stat_activity where datname=current_database() and wait_event='advisory' and pid<>pg_backend_pid()`;
        if (waiting[0].count > 0) {
          break;
        }
        if (probe === 99) {
          throw new Error("Allocator never waited on the contested queue lock");
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      await client`update rewrite_test_clock.clock set instant=instant+interval '1 day'`;
      await blocker`commit`;
      expect(await claiming).not.toBeNull();
      const [slot] = await client`select rewrite_date::text as day,(select (instant at time zone 'Asia/Ho_Chi_Minh')::date::text from rewrite_test_clock.clock) as expected from life_elder_rewrite_attempts`;
      expect(slot.day).toBe(slot.expected);
    } finally {
      await blocker`rollback`;
      await claiming;
      blocker.release();
      database.current.mockReturnValue(connection);
      await clockPool.end();
      await client.unsafe("drop schema rewrite_test_clock cascade");
    }
  });

  it("AC-1 staging skips an active thumbnail transaction before freezing its source", async () => {
    const source = await seedChapter({ number: 1 });
    const thumbnails = await client.reserve();
    await thumbnails`begin`;
    try {
      await thumbnails`select pg_advisory_xact_lock(1984121502,${source.chapter.id})`;
      expect(await stageLifeElderRewriteQueue()).toBe(0);
      expect(await connection.select().from(appSettings)).toEqual([]);
      await thumbnails`commit`;
      expect(await stageLifeElderRewriteQueue()).toBe(1);
    } finally {
      await thumbnails`rollback`;
      thumbnails.release();
    }
  });

  it("AC-1 a compilation cannot reserve publication when any member chapter is held", async () => {
    const held = await seedChapter({ number: 1 });
    const allowed = await seedChapter({ number: 2 });
    await stageLifeElderRewriteQueue({ videoIds: [held.video.id] });
    const [compilation] = await connection.insert(videos).values({ chapterId: allowed.chapter.id, status: "ready", assets: { "long.mp4": 801 },
      meta: { compilation: { videoIds: [held.video.id, allowed.video.id] } } as never,
      qc: { sourceAssetId: 801, machinePass: true, ownerOverride: true, decision: "publish" } as never }).returning();
    await expect(reserveVideoPublish({ videoId: compilation.id })).rejects.toThrow();
    const [saved] = await connection.select().from(videos).where(eq(videos.id, compilation.id));
    expect(saved.uploadStatus).toBe("none");
  });

  it("AC-5 upload reservation wins a concurrent race before queue staging", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    const publisher = await client.reserve();
    await publisher`begin`;
    try {
      await publisher`update videos set upload_status = 'uploading' where id = ${source.video.id}`;
      const staging = stageLifeElderRewriteQueue();
      for (let probe = 0; probe < 100; probe++) {
        const waiting = await client`select count(*)::int as count from pg_stat_activity
          where datname=current_database() and wait_event_type='Lock' and query like '%videos%for update%'`;
        if (waiting[0].count > 0) {
          break;
        }
        if (probe === 99) {
          throw new Error("Stager did not reach the contested PostgreSQL row lock");
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      await publisher`commit`;
      await staging;
      const [video] = await connection.select().from(videos).where(eq(videos.id, source.video.id));
      expect(video.uploadStatus).toBe("uploading");
      expect(video.meta?.slimRewriting).not.toBe(true);
      expect(await connection.select().from(appSettings)).toEqual([]);
    } finally {
      await publisher`rollback`;
      publisher.release();
    }
  });

  it("AC-5 staged hold fences uploader even when a stale worker restores ready status", async () => {
    const source = await seedChapter({ number: 1, status: "ready" });
    await stageLifeElderRewriteQueue();
    await connection.update(videos).set({ status: "ready", qc: { sourceAssetId: 301, machinePass: true, ownerOverride: true, decision: "publish" } as never }).where(eq(videos.id, source.video.id));
    await expect(reserveVideoPublish({ videoId: source.video.id })).rejects.toThrow();
    const [video] = await connection.select().from(videos).where(eq(videos.id, source.video.id));
    expect(video.uploadStatus).toBe("none");
  });

  it("AC-5 a new sibling cannot reserve publication while the chapter source remains held", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    const [sibling] = await connection.insert(videos).values({ chapterId: source.chapter.id, status: "ready", assets: { "long.mp4": 501 },
      qc: { sourceAssetId: 501, machinePass: true, ownerOverride: true, decision: "publish" } as never }).returning();
    await expect(reserveVideoPublish({ videoId: sibling.id })).rejects.toThrow();
    const [saved] = await connection.select().from(videos).where(eq(videos.id, sibling.id));
    expect(saved.uploadStatus).toBe("none");
  });

  it("AC-5 generic queue cannot release a pending hold, even when source was previously approved", async () => {
    const source = await seedChapter({ number: 1 });
    await stageLifeElderRewriteQueue();
    await expect(queueVideo(source.chapter.id)).rejects.toThrow();
    await expect(queueVideo(source.chapter.id, { ownerApproval: true })).rejects.toThrow();
    expect(await connection.select().from(videos)).toHaveLength(1);
  });

  it("AC-5 approval CAS never clears assets changed after the rewrite completed", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    await connection.update(videos).set({ assets: { "long.mp4": 777 } }).where(eq(videos.id, source.video.id));
    await connection.update(chapters).set({ status: "approved" }).where(eq(chapters.id, source.chapter.id));
    await expect(queueVideo(source.chapter.id, { ownerApproval: true })).rejects.toThrow("Tài sản video đã đổi");
    const [video] = await connection.select().from(videos);
    expect(video.assets).toEqual({ "long.mp4": 777 });
    expect(video.meta?.slimRewriting).toBe(true);
  });

  it("AC-5 explicit owner approval creates one replacement, retains original assets and is idempotent", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    await expect(queueVideo(source.chapter.id)).rejects.toThrow();
    await connection.update(chapters).set({ status: "approved" }).where(eq(chapters.id, source.chapter.id));
    const [replacementId, overlappingApprovalId] = await Promise.all([
      queueVideo(source.chapter.id, { ownerApproval: true }), queueVideo(source.chapter.id, { ownerApproval: true }),
    ]);
    expect(replacementId).not.toBe(source.video.id);
    expect(overlappingApprovalId).toBe(replacementId);
    expect(await queueVideo(source.chapter.id, { ownerApproval: true })).toBe(replacementId);
    const saved = await connection.select().from(videos).orderBy(videos.id);
    expect(saved).toHaveLength(2);
    expect(saved[0].status).toBe("held");
    expect(saved[0].assets).toEqual(source.video.assets);
    expect(saved[0].progress).toEqual(source.video.progress);
    expect(saved[0].meta?.slimRewriting).toBe(true);
    expect(saved[0].meta?.elderRewriteState).toBe("superseded");
    expect(saved[1].status).toBe("queued");
    expect(saved[1].assets).toEqual({});
    expect(saved[1].meta?.slimRewriting).not.toBe(true);
    expect(await chapterMainVideo(source.chapter.id)).toMatchObject({ id: replacementId });
    expect(await connection.select().from(appSettings)).toHaveLength(1);
  });

  it("AC-6 newly planned elder chapters stay outside the legacy rewrite queue", async () => {
    const source = await seedChapter({ number: 1 });
    await connection.update(chapters).set({ elderProfile: { age: 68, gender: "female", topicGroup: LifeElderTopicGroup.InheritanceConflict } }).where(eq(chapters.id, source.chapter.id));
    expect(await listLifeElderRewriteQueue()).toEqual([]);
    expect(await stageLifeElderRewriteQueue()).toBe(0);
    expect((await connection.select().from(videos))[0].status).toBe("queued");
  });

  it("AC-5 approval retry uses durable replacement identity after renderer replaces all public metadata", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    await connection.update(chapters).set({ status: "approved" }).where(eq(chapters.id, source.chapter.id));
    const [originalJob] = await client`select source,source_version from life_elder_rewrites where chapter_id=${source.chapter.id}`;
    const replacementId = await queueVideo(source.chapter.id, { ownerApproval: true });
    await connection.update(videos).set({ meta: { title: "Metadata mới từ render", description: "Đã dựng xong", tags: [], shortTitle: "", shortDescription: "" } }).where(eq(videos.id, replacementId));
    expect(await queueVideo(source.chapter.id, { ownerApproval: true })).toBe(replacementId);
    expect(await connection.select().from(videos)).toHaveLength(2);
    const [completedJob] = await client`select source,source_version from life_elder_rewrites where chapter_id=${source.chapter.id}`;
    const { replacementVideoId: recordedReplacementId, approvedChapterVersion, ...frozenEvidence } = completedJob.source_version;
    expect(recordedReplacementId).toBe(replacementId);
    expect(approvedChapterVersion).toMatchObject({ content: "Tôi 68 tuổi giữ sổ đỏ trước con dâu." });
    expect(frozenEvidence).toEqual(originalJob.source_version);
    expect(completedJob.source).toEqual(originalJob.source);
  });

});
