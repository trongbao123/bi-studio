import { openLifeElderTestDatabase } from "../tests/fixtures/life-elder-postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { chapters, series, videos, type Video } from "@/db/schema";
import { reserveVideoPublish } from "@/lib/studio-publish";
import { queueVideo } from "@/lib/story/videos";
import { setApprovedAction } from "@/app/actions";
import { writeChapterStep } from "@/lib/story/service";
import { redoLifeDoctorRounds } from "./opening-gate-sweep";
import { textProvider } from "@/lib/ai";
import { generateLifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { settleRenderPublications } from "./render-publication";
import { rewriteLifeElderQueue } from "./life-elder-rewrite";

/** Only a disposable localhost database is accepted for this destructive integration suite. */
const TEST_DATABASE_URL = process.env.LIFE_ELDER_TEST_DATABASE_URL;
/** Connection factory is replaced without mocking PostgreSQL concurrency or transactions. */
const database = vi.hoisted(() => ({ current: vi.fn() }));
vi.mock("@/lib/ai/chapter-write-quota", () => ({ chapterWritesRemain: vi.fn(async () => true), exhaustedMessage: vi.fn(async () => "Hôm nay đã đủ 2 chương, mai viết tiếp."), tryReserveChapterWrite: vi.fn(async (chapterId: number) => ({ dayKey: "test", chapterId, fresh: true, aiStarted: false })), withChapterWriteSlot: (_slot: unknown, run: () => Promise<unknown>) => run() }));
vi.mock("@/db", () => ({ db: database.current }));
vi.mock("@/lib/story/life-elder-candidate", () => ({ generateLifeElderCandidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));
vi.mock("@/lib/ai", async (load) => ({ ...(await load<typeof import("@/lib/ai")>()), textProvider: vi.fn() }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: vi.fn(async () => ({ pass: 80 })) }));
vi.mock("@/lib/story/videos", async load => ({ ...(await load<typeof import("@/lib/story/videos")>()), dispatchPublish: vi.fn(async () => true) }));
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

describe.skipIf(!TEST_DATABASE_URL)("AC-5 approval version and writer fencing", () => {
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
      const held = await connection.select().from(videos);
      expect(held.every(video => video.status === "held" && video.meta?.slimRewriting === true)).toBe(true);
      return { profile: { age: 68, gender: "female", topicGroup: "inheritance_conflict" }, title: "68 Tuổi, Con Đòi Nhà, Tôi Giữ Sổ Đỏ", outline: "Đề cương mới", storyBible: null, content: "Tôi 68 tuổi giữ sổ đỏ trước con dâu.", summary: "Tóm tắt mới", openingGate: null, openingStyle: "CLOCK", description: "Mô tả mới", thumbnailCaptions: { thumbnailText: "CON ĐÒI NHÀ", thumbnailTextConfront: "GIỮ SỔ", thumbnailTextReversal: "MẸ GIỮ NHÀ" }, words: 11000, warning: null } as never;
    });
  });

  afterAll(async () => {
    await closeFixture?.();
  });

  it("AC-5 requeues a failed approved replacement and permits new videos after supersession", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    const id = await queueVideo(source.chapter.id, { ownerApproval: true });
    await connection.update(videos).set({ status: "failed", error: "render failed" }).where(eq(videos.id, id));
    expect(await queueVideo(source.chapter.id, { ownerApproval: true })).toBe(id);
    const [retried] = await connection.select().from(videos).where(eq(videos.id, id));
    expect(retried).toMatchObject({ status: "queued", error: null, meta: { thumbnailText: "CON ĐÒI NHÀ", elderReviewCopy: { copy: { title: "68 Tuổi, Con Đòi Nhà, Tôi Giữ Sổ Đỏ" } } } });
    expect(await queueVideo(source.chapter.id, { ownerApproval: true })).not.toBe(source.video.id);
  });

  it("AC-8 an ordered upload skips the current export awaiting editor approval", async () => {
    const { video } = await seedChapter({ number: 1, status: "ready", overrides: {
      meta: { renderQueuePublishAt: new Date().toISOString(), renderPublicationPending: true, renderAutoPublishAsset: 301, editorApprovalAssetId: 301 },
    } });
    const upload = vi.fn();
    await settleRenderPublications("main", { id: video.id, upload });
    const [saved] = await connection.select().from(videos).where(eq(videos.id, video.id));
    expect(saved).toMatchObject({ status: "ready", uploadStatus: "none" });
    expect(upload).not.toHaveBeenCalled();
  });

  it("AC-5 changed evidence rolls back chapter approval through the real action", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    await connection.update(videos).set({ assets: { "long.mp4": 777 } }).where(eq(videos.id, source.video.id));
    const result = await setApprovedAction(source.chapter.id, true);
    expect(result.error).toContain("Tài sản video đã đổi");
    const [chapter] = await connection.select().from(chapters);
    expect(chapter.status).toBe("draft");
    expect(await connection.select().from(videos)).toHaveLength(1);
  });

  it("AC-5 edited reapproval revokes old ready replacement and creates a fresh empty release", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    expect((await setApprovedAction(source.chapter.id, true)).error).toBeUndefined();
    const oldId = await queueVideo(source.chapter.id, { ownerApproval: true });
    await connection.update(videos).set({ status: "ready", assets: { "long.mp4": 909 }, qc: { sourceAssetId: 909, machinePass: true, decision: "publish" } as never }).where(eq(videos.id, oldId));
    await setApprovedAction(source.chapter.id, false);
    await connection.update(chapters).set({ content: "Bản chủ kênh vừa chỉnh", updatedAt: new Date() }).where(eq(chapters.id, source.chapter.id));
    expect((await setApprovedAction(source.chapter.id, true)).error).toBeUndefined();
    const nextId = await queueVideo(source.chapter.id, { ownerApproval: true });
    expect(nextId).not.toBe(oldId);
    const [old] = await connection.select().from(videos).where(eq(videos.id, oldId));
    expect(old.status).toBe("held");
    expect(old.meta?.slimRewriting).toBe(true);
    expect(old.assets).toEqual({ "long.mp4": 909 });
    const [next] = await connection.select().from(videos).where(eq(videos.id, nextId));
    expect(next.status).toBe("queued");
    expect(next.assets).toEqual({});
    expect(next.meta?.elderReviewCopy).toBeUndefined();
    expect(next.meta?.thumbnailText).toBeUndefined();
  });

  it("AC-5 revoked replacement cannot publish after a stale renderer restores ready metadata", async () => {
    const source = await seedChapter({ number: 1 });
    await rewriteLifeElderQueue();
    await setApprovedAction(source.chapter.id, true);
    const oldId = await queueVideo(source.chapter.id, { ownerApproval: true });
    await setApprovedAction(source.chapter.id, false);
    await connection.update(chapters).set({ content: "Nội dung được duyệt lần sau" }).where(eq(chapters.id, source.chapter.id));
    await setApprovedAction(source.chapter.id, true);
    await connection.update(videos).set({ status: "ready", meta: { title: "Metadata stale renderer", description: "", tags: [], shortTitle: "", shortDescription: "" }, assets: { "long.mp4": 909 }, qc: { sourceAssetId: 909, machinePass: true, decision: "publish", ownerOverride: true } as never }).where(eq(videos.id, oldId));
    await expect(reserveVideoPublish({ videoId: oldId })).rejects.toThrow();
    const [saved] = await connection.select().from(videos).where(eq(videos.id, oldId));
    expect(saved.uploadStatus).toBe("none");
  });

  it("AC-5 Writer cannot overwrite a source held while awaiting AI", async () => {
    const source = await seedChapter({ number: 1 });
    await connection.update(chapters).set({ status: "draft" }).where(eq(chapters.id, source.chapter.id));
    await connection.update(series).set({ genre: "tiên hiệp" });
    vi.mocked(textProvider).mockReturnValue({ generateText: vi.fn(async () => {
      await connection.update(videos).set({ status: "held", meta: { slimRewriting: true, elderRewriteState: "pending" } as never }).where(eq(videos.id, source.video.id));
      return "Bản AI lỗi thời phải bị loại";
    }) } as never);
    await expect(writeChapterStep(source.chapter.id, "continue")).rejects.toThrow();
    const [chapter] = await connection.select().from(chapters);
    expect(chapter.content).toBe(source.chapter.content);
  });

  it("AC-5 doctorfix cannot reset the opening gate of a held source", async () => {
    const source = await seedChapter({ number: 1 });
    const openingGate = { status: "blocked" as const, reason: "Nguồn đang được bảo toàn" };
    await connection.update(chapters).set({ status: "draft", openingGate }).where(eq(chapters.id, source.chapter.id));
    await connection.update(videos).set({ status: "held", meta: { slimRewriting: true, elderRewriteState: "pending" } as never }).where(eq(videos.id, source.video.id));
    await expect(redoLifeDoctorRounds([source.chapter.id])).rejects.toThrow();
    const [chapter] = await connection.select().from(chapters);
    expect(chapter.openingGate).toEqual(openingGate);
  });
});
