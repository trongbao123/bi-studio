import { LifeElderRewriteState } from "./enums/LifeElderRewriteState.enum";
import { ownerRewriteInstruction } from "./owner-feedback";
import { isDeepStrictEqual } from "node:util";
import { chapters, videos, type Chapter } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { elderManualPublication, elderPublicationHeld } from "./life-elder-publication";

/** Automatic writing and approval must not mutate any chapter held by the elder rewrite queue. */
export async function hasLifeElderRewriteHold(chapterId: number): Promise<boolean> {
  const held = await db().execute(sql`select 1 where exists (select 1 from life_elder_rewrites where chapter_id=${chapterId} and state<>'approved')
    or exists (select 1 from videos where chapter_id=${chapterId} and meta->>'slimRewriting'='true'
      and meta->>'elderRewriteState' in ('pending','generating','awaiting_approval','conflict','failed'))`);
  return held.length > 0;
}

/** Reject premature owner approval while an elder candidate is still pending or generating. */
export async function validateLifeElderOwnerApproval(chapterId: number): Promise<void> {
  const incomplete = await db().execute(sql`select 1 where exists (select 1 from life_elder_rewrites where chapter_id=${chapterId}
    and state in ('pending','generating','conflict','failed')) or exists (select 1 from videos where chapter_id=${chapterId}
    and meta->>'elderRewriteState' in ('pending','generating','conflict','failed'))`);
  if (incomplete.length) {
    throw new Error("Truyện chưa viết lại xong theo ngách tuổi già; chưa thể duyệt dựng.");
  }
}

/** Preserve held source records against automatic writer and regrade entry points. */
export async function assertLifeElderSourceWritable(chapterId: number): Promise<void> {
  const held = await hasLifeElderRewriteHold(chapterId);
  const ownerContext = ownerRewriteInstruction.getStore();
  const acceptedOwner = ownerContext?.chapterId === chapterId;
  const queue = acceptedOwner ? await db().execute(sql`select state from life_elder_rewrites where chapter_id=${chapterId}`) : [];
  const ownerMayWrite = acceptedOwner && queue.length > 0 && queue[0].state === LifeElderRewriteState.AwaitingApproval;
  if (held && !ownerMayWrite) {
    throw new Error(`Truyện #${chapterId} đang chờ viết lại hoặc chờ chủ kênh duyệt bản tuổi già.`);
  }
}

/** Owner publication can release an approved replacement, but never a frozen member. */
interface ElderVideoPublicationCheck {
  /** Export being checked. */
  videoId: number;
  /** Present only in an explicit channel-owner upload. */
  ownerPublication?: true;
}

/** Recheck every retained compilation member against the persisted freeze evidence. */
export async function hasLifeElderVideoPublicationHold(input: ElderVideoPublicationCheck): Promise<boolean> {
  const { videoId, ownerPublication } = input;
  const held = ownerPublication ? elderPublicationHeld : sql<boolean>`(${elderPublicationHeld} or ${elderManualPublication})`;
  const [video] = await db().select({ held }).from(videos).where(eq(videos.id, videoId));

  return Boolean(video?.held);
}

/** Result writes retain the exact story source read before starting AI. */
interface WritableChapterSave {
  /** Source used by the worker to generate the result. */
  source: Chapter;
  /** Persisted result for that source. */
  changes: Partial<Omit<Chapter, "id" | "seriesId" | "createdAt">>;
}

/** Lock in stage order and reject results generated from a changed or held source. */
export async function saveWritableChapter({ source, changes }: WritableChapterSave): Promise<Chapter> {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select id from chapters where id=${source.id} for update`);
    await connection.execute(sql`select id from videos where chapter_id=${source.id} order by id for update`);
    const [current] = await connection.select().from(chapters).where(eq(chapters.id, source.id));
    const expectedSource = chapterSource(source);
    const currentSource = current ? chapterSource(current) : null;
    const sameSource = isDeepStrictEqual(currentSource, expectedSource);
    if (!sameSource) {
      throw new Error("Nội dung chương đã đổi trong lúc AI đang chạy; kết quả cũ không được ghi đè.");
    }

    const queue = await connection.execute(sql`select state from life_elder_rewrites where chapter_id=${source.id} for update`);
    const ownerContext = ownerRewriteInstruction.getStore();
    const acceptedOwner = ownerContext?.chapterId === source.id;
    const ownerMayWrite = acceptedOwner && queue.length > 0 && queue[0].state === LifeElderRewriteState.AwaitingApproval;
    const held = await connection.execute(sql`select 1 where exists (select 1 from life_elder_rewrites where chapter_id=${source.id} and state<>'approved')
      or exists (select 1 from videos where chapter_id=${source.id} and meta->>'slimRewriting'='true'
        and meta->>'elderRewriteState' in ('pending','generating','awaiting_approval','conflict','failed'))`);
    if (held.length && !ownerMayWrite) {
      throw new Error(`Truyện #${source.id} đang chờ viết lại hoặc chờ chủ kênh duyệt bản tuổi già.`);
    }

    const [saved] = await connection.update(chapters).set(changes).where(eq(chapters.id, source.id)).returning();

    return saved;
  });
}

/** Timestamps do not change the story contract; all persisted story fields do. */
function chapterSource(chapter: Chapter) {
  const { createdAt, updatedAt, ...source } = chapter;
  void createdAt;
  void updatedAt;

  return source;
}
