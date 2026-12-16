import { LifeElderRewriteState } from "./enums/LifeElderRewriteState.enum";
import { isLifeStory, lifeTargetWords } from "./life";
import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";

/** Identity selected by the owner before dispatch. */
export interface OwnerRewriteRequest {
  /** Source chapter. */
  chapterId: number;
  /** Exact unused note accepted by this worker. */
  feedbackId: number;
}

/** Immutable instruction accepted for one chapter generation. */
export interface OwnerRewriteContext {
  /** Chapter authorized by the reservation. */
  chapterId: number;
  /** Original owner note pinned across writer and Doctor calls. */
  body: string;
}

/** Accepted note and the series-specific continuation budget. */
export interface AcceptedOwnerRewrite {
  /** Actual length target used by the life-story writer. */
  targetWords: number;
  /** Text copied from the exact claimed feedback row. */
  body: string;
}

/** Isolate accepted instructions from concurrent chapter jobs. */
export const ownerRewriteInstruction = new AsyncLocalStorage<OwnerRewriteContext>();

/** Consume only the newest unused note while serializing workers on the chapter. */
export async function acceptOwnerRewrite(request: OwnerRewriteRequest): Promise<AcceptedOwnerRewrite | null> {
  return withReservedTransaction(async connection => {
    const sources = await connection.execute(sql`select c.id,c.number,s.channel,s.genre,s.target_words from chapters c join series s on s.id=c.series_id where c.id=${request.chapterId} for update of c`);
    if (!sources.length) return null;

    const queues = await connection.execute(sql`select state from life_elder_rewrites where chapter_id=${request.chapterId} for update`);
    if (queues.length && queues[0].state !== LifeElderRewriteState.AwaitingApproval) throw new Error("Truyện chưa sẵn sàng nhận góp ý viết lại.");

    const legacyHeld = await connection.execute(sql`select id from videos where chapter_id=${request.chapterId} and meta->>'slimRewriting'='true'`);
    if (!queues.length && legacyHeld.length) throw new Error("Nguồn giữ cũ chưa có bằng chứng hàng đợi.");

    const notes = await connection.execute(sql`select id,body from chapter_feedback where chapter_id=${request.chapterId} and used_at is null order by created_at desc,id desc limit 1 for update`);
    const note = notes[0];
    if (!note || Number(note.id) !== request.feedbackId) return null;

    await connection.execute(sql`select id from videos where chapter_id=${request.chapterId} order by id for update`);
    const active = await connection.execute(sql`select id from videos where chapter_id=${request.chapterId} and (status in ('rendering','published') or upload_status in ('uploading','scheduled') or youtube_video_id is not null or youtube_short_id is not null) for update`);
    if (active.length) throw new Error("Video đang dựng hoặc đã đăng; không thể viết lại.");

    await connection.execute(sql`update chapter_feedback set used_at=now() where id=${request.feedbackId}`);
    await connection.execute(sql`update chapters set status='outline',updated_at=now() where id=${request.chapterId}`);
    if (!queues.length) {
      await connection.execute(sql`update videos set status='held',meta=coalesce(meta,'{}'::jsonb)||jsonb_build_object('ownerFeedbackSuperseded',true) where chapter_id=${request.chapterId}`);
    }
    const storyGenre = { genre: String(sources[0].genre) };
    const targetWords = isLifeStory(storyGenre) ? lifeTargetWords(Number(sources[0].number)) : Number(sources[0].target_words);
    const body = String(note.body);
    const accepted = { targetWords, body };

    return accepted;
  });
}

/** Retain manual review even when generation fails. */
export async function holdOwnerRewrite(chapterId: number): Promise<void> {
  await db().execute(sql`update chapters set status='draft',updated_at=now() where id=${chapterId} and status='outline'`);
}

/** Series-specific owner learning is bounded and restricted to the last thirty days. */
export async function ownerLearningForSeries(seriesId: number): Promise<string> {
  const [history] = await db().execute(sql`select left(string_agg(notes.body, chr(10) order by notes.created_at desc, notes.id desc), 1500) as guidance
    from (select f.id, f.created_at, left(f.body, 1500) as body from chapter_feedback f
      join chapters c on c.id=f.chapter_id where c.series_id=${seriesId} and f.created_at between now()-interval '30 days' and now()
      order by f.created_at desc, f.id desc limit 750) notes`);
  const guidance = String(history?.guidance ?? "");

  return guidance;
}
