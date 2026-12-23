import { LIFE_ELDER_REWRITE_APPROVAL_MESSAGE, LIFE_ELDER_REWRITE_DAILY_LIMIT } from "@/lib/story/constants/life-elder-rewrite.constant";
import { eq, sql } from "drizzle-orm";
import { describeElderRewriteError, ElderRewriteFailure } from "@/lib/story/life-elder-rewrite-failure";
import { elderStoryDigest } from "@/lib/story/life-elder-review-copy";
import { chapterWritesRemain, logChapterWritesExhausted, tryReserveChapterWrite, withChapterWriteSlot, type ChapterWriteSlot } from "@/lib/ai/chapter-write-quota";
import { LifeRewriteDeadline } from "./life-budget";
import { chapters, type LifeElderAttemptFailure } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { generateLifeElderCandidate, type LifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { lifeTargetUpsert } from "@/lib/story/life-target";
import { listLifeElderRewriteQueue, markLifeElderRewriteFailure, releaseLifeElderRewrite, withLifeElderRewriteWorker, stageLifeElderRewriteQueue, type LifeElderRewriteReservation, type LifeElderRewriteSelection } from "./life-elder-rewrite-store";

export { listLifeElderRewriteQueue };

/** One failed candidate retains both its chapter identity and operator-readable cause. */
export interface LifeElderRewriteError extends LifeElderAttemptFailure {
  /** Source story whose durable hold remains active. */
  chapterId: number;
}

/** Each run reports committed stories and retains individual failures for operator review. */
export interface LifeElderRewriteResult {
  /** Newly staged source chapters. */
  held: number;
  /** Candidates committed behind manual approval. */
  rewritten: number;
  /** Per-story failure; source backups and holds remain durable. */
  errors: LifeElderRewriteError[];
}

/** Candidate persistence requires both its immutable source and durable claim identity. */
interface PersistLifeElderCandidateInput {
  /** Irrevocable database reservation. */
  reservation: LifeElderRewriteReservation;
  /** Fully generated and checked candidate. */
  candidate: LifeElderCandidate;
}

/** Compare original staged evidence before committing generated data, then retain the owner hold. */
async function persistLifeElderCandidate(rewrite: PersistLifeElderCandidateInput): Promise<void> {
  const { reservation, candidate } = rewrite;
  await withReservedTransaction(async connection => {
    const versions = await connection.execute(sql`select q.chapter_id from life_elder_rewrites q join chapters c on c.id=q.chapter_id
      where q.chapter_id=${reservation.chapterId} and q.state='generating' and q.claimed_at::text=${reservation.claimToken}
      and to_jsonb(c)=q.source_version->'chapter' for update of q,c`);
    if (!versions.length) {
      throw new ElderRewriteFailure("Nguồn truyện đã đổi hoặc lượt viết đã hết quyền; giữ bản hiện tại để chủ kênh xem.");
    }

    await connection.execute(sql`select id from videos where chapter_id=${reservation.chapterId} order by id for update`);
    const unsafe = await connection.execute(sql`select id from videos where chapter_id=${reservation.chapterId}
      and (youtube_video_id is not null or youtube_short_id is not null or upload_status in ('uploading','scheduled') or meta->>'slimRewriting' is distinct from 'true')`);
    if (unsafe.length) {
      throw new ElderRewriteFailure("Trạng thái đăng hoặc giữ video đã đổi; không ghi đè nguồn.");
    }

    const changedVideos = await connection.execute(sql`select chapter_id from life_elder_rewrites q where q.chapter_id=${reservation.chapterId}
      and q.source_version->'videos' is distinct from
        (select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id)
          from videos v where v.chapter_id=${reservation.chapterId})`);
    if (changedVideos.length) {
      throw new ElderRewriteFailure("Tài sản hoặc thông tin video nguồn đã đổi; giữ dữ liệu hiện tại để chủ kênh xem.");
    }

    const publicCopy = { title: candidate.title, description: candidate.description, ...candidate.thumbnailCaptions };
    const elderReviewCopy = candidate.thumbnailCaptions && { storyDigest: elderStoryDigest(candidate.content), copy: publicCopy };
    const elderOpeningWarning = candidate.elderOpeningWarning ?? null;
    const reviewedMeta = JSON.stringify({ ...publicCopy, elderReviewCopy, elderOpeningWarning });

    await connection.update(chapters).set({ title: candidate.title, outline: candidate.outline, storyBible: candidate.storyBible, content: candidate.content,
      summary: candidate.summary, openingGate: candidate.openingGate, openingStyle: candidate.openingStyle, elderProfile: candidate.profile, status: "draft", updatedAt: new Date() }).where(eq(chapters.id, reservation.chapterId));
    await connection.execute(lifeTargetUpsert({ chapterId: reservation.chapterId, words: candidate.targetWords }));
    await connection.execute(sql`update life_elder_rewrites set state='awaiting_approval' where chapter_id=${reservation.chapterId}`);
    await connection.execute(sql`update videos set status='held',error=${LIFE_ELDER_REWRITE_APPROVAL_MESSAGE},meta=coalesce(meta,'{}'::jsonb)||${reviewedMeta}::jsonb||jsonb_build_object('slimRewriting',true,'elderRewriteState','awaiting_approval') where chapter_id=${reservation.chapterId}`);
    await connection.execute(sql`update life_elder_rewrites set source_version=source_version||jsonb_build_object('approvalVideos',
      (select jsonb_agg(to_jsonb(v) order by v.id) from videos v where v.chapter_id=${reservation.chapterId})) where chapter_id=${reservation.chapterId}`);
  });
}

/** Stage every source first; both this dispatch and the Vietnam database day enforce the attempt limit. */
export async function rewriteLifeElderQueue(selection: LifeElderRewriteSelection = {}): Promise<LifeElderRewriteResult> {
  const held = await stageLifeElderRewriteQueue(selection);
  const rewriteSummary: LifeElderRewriteResult = { held, rewritten: 0, errors: [] };
  const deadline = new LifeRewriteDeadline();
  try {
    const completed = await withLifeElderRewriteWorker({ selection, work: async reserveNext => {
      for (let attempt = 0; attempt < LIFE_ELDER_REWRITE_DAILY_LIMIT; attempt++) {
        if (deadline.expired) {
          console.warn("Dừng giữ thêm chương vì đã hết ngân sách thời gian viết lại.");
          if (attempt === 0) {
            deadline.assertAvailable();
          }
          return rewriteSummary;
        }
        if (!(await chapterWritesRemain())) {
          return rewriteSummary;
        }

        const reservation = await reserveNext();
        if (!reservation) {
          return rewriteSummary;
        }

        const slot = await tryReserveChapterWrite(reservation.chapterId);
        if (!slot) {
          await releaseLifeElderRewrite(reservation);
          await logChapterWritesExhausted();
          return rewriteSummary;
        }

        const failure = await settleRewriteAttempt({ reservation, deadline, slot });
        if (failure) {
          rewriteSummary.errors.push(failure);
        } else {
          rewriteSummary.rewritten++;
        }
      }

      return rewriteSummary;
    } });

    return completed ?? rewriteSummary;
  } finally {
    deadline.close();
  }
}


/** The original reserved identity fences either outcome of generation. */
interface SettleRewriteAttemptInput {
  /** Committed attempt identity and original source. */
  reservation: LifeElderRewriteReservation;
  /** Process deadline shared across reservations. */
  deadline: LifeRewriteDeadline;
  /** Chapter-write allowance already held for this source. */
  slot: ChapterWriteSlot;
}

/** Resolve the public cause independently from private gate feedback stored in the ledger. */
function failureDuringAttempt(error: unknown, deadline: LifeRewriteDeadline): ElderRewriteFailure {
  if (deadline.expired) {
    return new ElderRewriteFailure("Đã hết ngân sách thời gian viết lại.");
  }

  return describeElderRewriteError(error);
}

/** Settle exactly one reserved slot before asking the allocator for another. */
async function settleRewriteAttempt({ reservation, deadline, slot }: SettleRewriteAttemptInput): Promise<LifeElderRewriteError | null> {
  let progress: Pick<LifeElderAttemptFailure, "stage" | "lastDoctorScore"> = { stage: "outline", lastDoctorScore: null };
  try {
    const candidate = await withChapterWriteSlot(slot, async () => {
      deadline.assertAvailable();

      const generated = await generateLifeElderCandidate({
        chapter: reservation.source.chapter,
        series: reservation.source.series,
        videos: reservation.source.videos,
        signal: deadline.signal,
        onProgress: observed => { progress = observed; },
      });

      return generated;
    });

    deadline.assertAvailable();
    progress = { ...progress, stage: "persist" };
    await persistLifeElderCandidate({ reservation, candidate });
    return null;
  } catch (error) {
    const reason = failureDuringAttempt(error, deadline);
    const failure = { ...progress, message: reason.publicReason, chapterId: reservation.chapterId };

    console.error("Lượt viết lại thất bại", JSON.stringify(failure));
    await markLifeElderRewriteFailure(reservation, { ...progress, message: reason.message });
    return failure;
  }
}
