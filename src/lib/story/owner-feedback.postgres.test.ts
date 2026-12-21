import { writeChapterStep } from "./service";
import { eq } from "drizzle-orm";
import { rewriteFromOwnerFeedback } from "../../../pipeline/owner-rewrite";
import { OWNER_REWRITE_LOCK_NAMESPACE } from "./constants/owner-feedback.constant";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/postgres-js";
import { openLifeElderTestDatabase } from "../../../tests/fixtures/life-elder-postgres";
import * as schema from "@/db/schema";
import { acceptOwnerRewrite, commitOwnerRewrite, ownerLearningForSeries, ownerRewriteInstruction } from "./owner-feedback";
import { LifeElderRewriteState } from "./enums/LifeElderRewriteState.enum";
import { saveWritableChapter } from "./life-elder-hold";

const database = vi.hoisted(() => ({ current: vi.fn() }));
vi.mock("./service", () => ({ writeChapterStep: vi.fn() }));
vi.mock("@/db", () => ({ db: database.current }));
const testUrl = process.env.LIFE_ELDER_TEST_DATABASE_URL;
let fixture: Awaited<ReturnType<typeof openLifeElderTestDatabase>>;
let connection: ReturnType<typeof drizzle<typeof schema>>;

describe.skipIf(!testUrl)("owner feedback PostgreSQL contract", () => {
  beforeAll(async () => {
    fixture = await openLifeElderTestDatabase(testUrl!);
    connection = drizzle(fixture.client, { schema });
    database.current.mockReturnValue(connection);
  }, 120000);
  afterAll(async () => fixture?.close());
  it("AC-owner live advisory lock rejects overlapping newer feedback before claim", async () => {
    const reserved = await fixture.client.reserve();
    await reserved`begin`;
    try {
      await reserved`select pg_advisory_xact_lock(${OWNER_REWRITE_LOCK_NAMESPACE},99999)`;
      await expect(rewriteFromOwnerFeedback({ chapterId: 99999, feedbackId: 2 })).rejects.toThrow("đang được viết lại");
    } finally {
      await reserved`rollback`;
      reserved.release();
    }
  });
  it("preserves chapter, unused feedback and video after a partial writer failure", async () => {
    const [story] = await connection.insert(schema.series).values({ title: "Bộ", genre: "Chuyện đời", premise: "", bible: "" }).returning();
    const [chapter] = await connection.insert(schema.chapters).values({ seriesId: story.id, number: 1, title: "Nguồn", outline: "Dàn ý", content: "Bản gốc" }).returning();
    const [note] = await connection.insert(schema.chapterFeedback).values({ chapterId: chapter.id, body: "Sửa kết" }).returning();
    const [video] = await connection.insert(schema.videos).values({ chapterId: chapter.id }).returning();
    vi.mocked(writeChapterStep).mockImplementationOnce(async () => {
      await saveWritableChapter({ source: chapter, changes: { content: "Nửa đầu", summary: "" } });
      return { enough: false } as never;
    }).mockRejectedValueOnce(new Error("Writer timeout"));
    await expect(rewriteFromOwnerFeedback({ chapterId: chapter.id, feedbackId: note.id })).rejects.toThrow("Writer timeout");
    expect(await connection.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id))).toEqual([chapter]);
    expect(await connection.select().from(schema.chapterFeedback).where(eq(schema.chapterFeedback.id, note.id))).toEqual([note]);
    expect(await connection.select().from(schema.videos).where(eq(schema.videos.id, video.id))).toEqual([video]);
  });
  it("AC-owner awaiting approval keeps video evidence and scopes writer saves", async () => {
    const [story] = await connection.insert(schema.series).values({ title: "Bộ thử", genre: "Chuyện đời", premise: "Gia đình", bible: "" }).returning();
    const [chapter] = await connection.insert(schema.chapters).values({ seriesId: story.id, number: 1, title: "Truyện", outline: "Dàn ý", content: "Bản cũ", status: "draft" }).returning();
    const [video] = await connection.insert(schema.videos).values({ chapterId: chapter.id, status: "held", meta: { title: "Bản gốc", description: "", shortTitle: "", shortDescription: "", tags: [], slimRewriting: true, elderRewriteState: LifeElderRewriteState.AwaitingApproval } }).returning();
    await fixture.client`insert into life_elder_rewrites (chapter_id,source,source_version,state) values (${chapter.id},'{}','{}','awaiting_approval')`;
    const [feedback] = await connection.insert(schema.chapterFeedback).values({ chapterId: chapter.id, body: "Giữ nhân vật nhất quán" }).returning();
    const accepted = await acceptOwnerRewrite({ chapterId: chapter.id, feedbackId: feedback.id });
    expect(accepted?.body).toBe(feedback.body);
    const source = chapter;
    await expect(saveWritableChapter({ source, changes: { content: "Không có quyền" } })).rejects.toThrow();
    const context = { chapterId: chapter.id, body: feedback.body, draft: chapter };
    await ownerRewriteInstruction.run(context, async () => {
      await saveWritableChapter({ source, changes: { content: "Bản mới" } });
    });
    expect(await commitOwnerRewrite({ chapterId: chapter.id, feedbackId: feedback.id }, accepted!, context.draft)).toBe(true);
    const [retainedVideo] = await connection.select().from(schema.videos).where(eq(schema.videos.id, video.id));
    expect(retainedVideo).toEqual(video);
    expect(await acceptOwnerRewrite({ chapterId: chapter.id, feedbackId: feedback.id })).toBeNull();
  });
  it("fences changed sources, replacement claims and newer notes before publication", async () => {
    const [story] = await connection.insert(schema.series).values({ title: "Bộ", genre: "Chuyện đời", premise: "", bible: "" }).returning();
    const [chapter] = await connection.insert(schema.chapters).values({ seriesId: story.id, number: 1, title: "Nguồn", outline: "" }).returning();
    const [note] = await connection.insert(schema.chapterFeedback).values({ chapterId: chapter.id, body: "Sửa kết" }).returning();
    const request = { chapterId: chapter.id, feedbackId: note.id };
    const claim = (await acceptOwnerRewrite(request))!;
    const draft = { ...chapter, content: "Bản viết lại" };
    await expect(acceptOwnerRewrite(request)).rejects.toThrow("đang được viết lại");
    await fixture.client`update app_settings set updated_at=now()-interval '5 hours' where key=${`ownerRewriteClaim:${chapter.id}`}`;
    const replacement = (await acceptOwnerRewrite(request))!;
    await expect(commitOwnerRewrite(request, claim, draft)).rejects.toThrow("quyền viết đã đổi");
    await connection.update(schema.chapters).set({ content: "Chủ kênh vừa sửa" }).where(eq(schema.chapters.id, chapter.id));
    await expect(commitOwnerRewrite(request, replacement, draft)).rejects.toThrow("Nguồn chương");
    await connection.insert(schema.chapterFeedback).values({ chapterId: chapter.id, body: "Ý mới" });
    expect(await commitOwnerRewrite(request, replacement, draft)).toBe(false);
    const [rejection] = await fixture.client`select value from app_settings where key=${`ownerRewriteRejected:${chapter.id}:${note.id}`}`;
    expect(rejection.value).toBe(true);
    const [retained] = await connection.select().from(schema.chapters).where(eq(schema.chapters.id, chapter.id));
    expect(retained.content).toBe("Chủ kênh vừa sửa");
    expect(await connection.select().from(schema.chapterFeedback).where(eq(schema.chapterFeedback.id, note.id))).toEqual([note]);
  });
  it("AC-owner learning excludes old and unrelated notes and caps total characters", async () => {
    const [story] = await connection.insert(schema.series).values({ title: "Bộ riêng", genre: "Chuyện đời", premise: "Nhà", bible: "" }).returning();
    const [chapter] = await connection.insert(schema.chapters).values({ seriesId: story.id, number: 1, title: "Truyện riêng", outline: "Dàn ý" }).returning();
    const [otherStory] = await connection.insert(schema.series).values({ title: "Khác", genre: "Chuyện đời", premise: "", bible: "" }).returning();
    const [otherChapter] = await connection.insert(schema.chapters).values({ seriesId: otherStory.id, number: 1, title: "Khác", outline: "" }).returning();
    await connection.insert(schema.chapterFeedback).values([
      { chapterId: otherChapter.id, body: "Sai bộ truyện" },
      { chapterId: chapter.id, body: "Đã quá hạn", createdAt: new Date(Date.now() - 31 * 86400000) },
      { chapterId: chapter.id, body: "Góp ý trước", createdAt: new Date(Date.now() - 86400000) },
      { chapterId: chapter.id, body: "Góp ý sau" },
    ]);
    expect(await ownerLearningForSeries(story.id)).toBe("Góp ý sau\nGóp ý trước");
    const latest = "a".repeat(2000);
    await connection.insert(schema.chapterFeedback).values({ chapterId: chapter.id, body: latest });
    expect(await ownerLearningForSeries(story.id)).toBe(latest.slice(0, 1500));
  });

});
