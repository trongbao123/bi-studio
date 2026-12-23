import { LifeElderRewriteState } from "./enums/LifeElderRewriteState.enum";
import { isLifeStory, LIFE_TARGET_WORDS } from "./life";
import { lifeTargetUpsert } from "./life-target";
import { AsyncLocalStorage } from "node:async_hooks";
import { isDeepStrictEqual } from "node:util";
import { chapters, type Chapter } from "@/db/schema";
import { OWNER_REWRITE_LEASE_MINUTES, OWNER_REWRITE_LOCK_NAMESPACE } from "./constants/owner-feedback.constant";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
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
  /** Private chapter version advanced by writer steps. */
  draft?: Chapter;
  /** Original owner note pinned across writer and Doctor calls. */
  body: string;
  /** Mục tiêu số từ dùng cho mọi bước của lượt viết lại. */
  targetWords?: number;
}

/** Accepted note and the series-specific continuation budget. */
export interface AcceptedOwnerRewrite {
  /** Original persisted chapter for optimistic concurrency. */
  source: Chapter;
  /** Fencing token for this generation. */
  token: string;
  /** Actual length target used by the life-story writer. */
  targetWords: number;
  /** Chuyện đời: ghi bản viết lại xong thì lưu mục tiêu này cho chương. */
  recordsLifeTarget?: boolean;
  /** Text copied from the exact claimed feedback row. */
  body: string;
}

/** Isolate accepted instructions from concurrent chapter jobs. */
export const ownerRewriteInstruction = new AsyncLocalStorage<OwnerRewriteContext>();

/** Retrieve private writer state only for the claimed chapter. */
export function ownerChapterDraft(chapterId: number): Chapter | undefined {
  const draft = ownerRewriteInstruction.getStore()?.draft;

  return draft?.id === chapterId ? draft : undefined;
}

/** Recheck the source, note and publication state under the chapter lock. */
async function lockRewriteSource(connection: ReturnType<typeof db>, request: OwnerRewriteRequest) {
  const lock = await connection.execute(sql`select pg_try_advisory_xact_lock(${OWNER_REWRITE_LOCK_NAMESPACE},${request.chapterId}) as acquired`);
  if (!lock[0]?.acquired) {
    throw new Error("Chương đang được viết lại.");
  }

  const [source] = await connection.select().from(chapters).where(eq(chapters.id, request.chapterId)).for("update");
  if (!source) {
    throw new Error("Không tìm thấy chương.");
  }

  const [note] = await connection.execute(sql`select id,body,used_at from chapter_feedback where chapter_id=${request.chapterId} order by created_at desc,id desc limit 1 for update`);
  if (note && Number(note.id) !== request.feedbackId) {
    await connection.execute(sql`insert into app_settings(key,value) values (${`ownerRewriteRejected:${request.chapterId}:${request.feedbackId}`},'true'::jsonb) on conflict do nothing`);
    return null;
  }
  if (!note || note.used_at) {
    return null;
  }

  const queues = await connection.execute(sql`select state from life_elder_rewrites where chapter_id=${request.chapterId} for update`);
  if (queues.length && queues[0].state !== LifeElderRewriteState.AwaitingApproval) throw new Error("Truyện chưa sẵn sàng nhận góp ý viết lại.");

  const legacyHeld = await connection.execute(sql`select id from videos where chapter_id=${request.chapterId} and meta->>'slimRewriting'='true'`);
  if (!queues.length && legacyHeld.length) throw new Error("Nguồn giữ cũ chưa có bằng chứng hàng đợi.");

  await connection.execute(sql`select id from videos where chapter_id=${request.chapterId} order by id for update`);
  const active = await connection.execute(sql`select id from videos where chapter_id=${request.chapterId} and (status in ('rendering','published') or upload_status in ('uploading','scheduled') or youtube_video_id is not null or youtube_short_id is not null) for update`);
  if (active.length) throw new Error("Video đang dựng hoặc đã đăng; không thể viết lại.");

  return { source, note, preserveElderVideos: queues.length > 0 };
}

/** Claim a chapter without consuming feedback or changing the published source. */
export async function acceptOwnerRewrite(request: OwnerRewriteRequest): Promise<AcceptedOwnerRewrite | null> {
  return withReservedTransaction(async connection => {
    const locked = await lockRewriteSource(connection, request);
    if (!locked) {
      return null;
    }

    const { source, note } = locked;
    const key = `ownerRewriteClaim:${source.id}`;
    const token = randomUUID();
    const lease = await connection.execute(sql`insert into app_settings(key,value) values (${key},to_jsonb(${token}::text))
      on conflict(key) do update set value=excluded.value,updated_at=now() where app_settings.updated_at < now()-make_interval(mins => ${OWNER_REWRITE_LEASE_MINUTES}::integer) returning key`);
    if (!lease.length) {
      throw new Error("Chương đang được viết lại.");
    }

    const [series] = await connection.execute(sql`select genre,target_words from series where id=${source.seriesId}`);
    const recordsLifeTarget = isLifeStory({ genre: String(series.genre) });
    const targetWords = recordsLifeTarget ? LIFE_TARGET_WORDS : Number(series.target_words);

    return { source, token, targetWords, recordsLifeTarget, body: String(note.body) };
  });
}

/** Publish a fully graded draft only while the source and claim still match. */
export async function commitOwnerRewrite(request: OwnerRewriteRequest, claim: AcceptedOwnerRewrite, draft: Chapter): Promise<boolean> {
  return withReservedTransaction(async connection => {
    const locked = await lockRewriteSource(connection, request);
    if (!locked) {
      return false;
    }

    const { source, note, preserveElderVideos } = locked;
    const key = `ownerRewriteClaim:${source.id}`;
    const released = await connection.execute(sql`delete from app_settings where key=${key} and value=to_jsonb(${claim.token}::text) returning key`);
    const unchangedClaim = released.length && isDeepStrictEqual(source, claim.source) && note.body === claim.body;
    if (!unchangedClaim) {
      throw new Error("Nguồn chương hoặc quyền viết đã đổi.");
    }

    const { content, outline, storyBible, openingGate, openingStyle, summary, dossier, factIssues } = draft;
    await connection.update(chapters).set({ content, outline, storyBible, openingGate, openingStyle, summary, dossier, factIssues, status: "draft", updatedAt: new Date() }).where(eq(chapters.id, source.id));
    await connection.execute(sql`update chapter_feedback set used_at=now() where id=${request.feedbackId}`);
    if (claim.recordsLifeTarget) {
      await connection.execute(lifeTargetUpsert({ chapterId: source.id, words: claim.targetWords }));
    }

    if (!preserveElderVideos) {
      await connection.execute(sql`update videos set status='held',meta=coalesce(meta,'{}'::jsonb)||jsonb_build_object('ownerFeedbackSuperseded',true) where chapter_id=${request.chapterId}`);
    }

    return true;
  });
}

/** A failed or fenced worker releases only its own lease. */
export async function releaseOwnerRewrite(chapterId: number, token: string): Promise<void> {
  await db().execute(sql`delete from app_settings where key=${`ownerRewriteClaim:${chapterId}`} and value=to_jsonb(${token}::text)`);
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
