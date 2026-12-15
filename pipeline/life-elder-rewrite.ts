import { LIFE_ELDER_REWRITE_APPROVAL_MESSAGE, LIFE_ELDER_REWRITE_DAILY_LIMIT } from "@/lib/story/constants/life-elder-rewrite.constant";
import { eq, sql } from "drizzle-orm";
import { chapters } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { generateLifeElderCandidate, type LifeElderCandidate } from "@/lib/story/life-elder-candidate";
import { listLifeElderRewriteQueue, reserveLifeElderRewrite, stageLifeElderRewriteQueue, type LifeElderRewriteReservation, type LifeElderRewriteSelection } from "./life-elder-rewrite-store";

export { listLifeElderRewriteQueue };

/** One failed candidate retains both its chapter identity and operator-readable cause. */
export interface LifeElderRewriteError {
  /** Source story whose durable hold remains active. */
  chapterId: number;
  /** Failure description without source content or prompts. */
  message: string;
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
      throw new Error("Nguồn truyện đã đổi hoặc lượt viết đã hết quyền; giữ bản hiện tại để chủ kênh xem.");
    }

    await connection.execute(sql`select id from videos where chapter_id=${reservation.chapterId} order by id for update`);
    const unsafe = await connection.execute(sql`select id from videos where chapter_id=${reservation.chapterId}
      and (youtube_video_id is not null or youtube_short_id is not null or upload_status in ('uploading','scheduled') or meta->>'slimRewriting' is distinct from 'true')`);
    if (unsafe.length) {
      throw new Error("Trạng thái đăng hoặc giữ video đã đổi; không ghi đè nguồn.");
    }

    const changedVideos = await connection.execute(sql`select chapter_id from life_elder_rewrites q where q.chapter_id=${reservation.chapterId}
      and q.source_version->'videos' is distinct from
        (select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id)
          from videos v where v.chapter_id=${reservation.chapterId})`);
    if (changedVideos.length) {
      throw new Error("Tài sản hoặc thông tin video nguồn đã đổi; giữ dữ liệu hiện tại để chủ kênh xem.");
    }

    await connection.update(chapters).set({ title: candidate.title, outline: candidate.outline, storyBible: candidate.storyBible, content: candidate.content,
      summary: candidate.summary, openingGate: candidate.openingGate, openingStyle: candidate.openingStyle, elderProfile: candidate.profile, status: "draft", updatedAt: new Date() }).where(eq(chapters.id, reservation.chapterId));
    await connection.execute(sql`update life_elder_rewrites set state='awaiting_approval' where chapter_id=${reservation.chapterId}`);
    await connection.execute(sql`update videos set status='held',error=${LIFE_ELDER_REWRITE_APPROVAL_MESSAGE},meta=coalesce(meta,'{}'::jsonb)||jsonb_build_object('slimRewriting',true,'elderRewriteState','awaiting_approval','title',${candidate.title}::text,'description',${candidate.description}::text) where chapter_id=${reservation.chapterId}`);
    await connection.execute(sql`update life_elder_rewrites set source_version=source_version||jsonb_build_object('approvalVideos',
      (select jsonb_agg(to_jsonb(v) order by v.id) from videos v where v.chapter_id=${reservation.chapterId})) where chapter_id=${reservation.chapterId}`);
  });
}

/** Stage every source first; both this dispatch and the Vietnam database day enforce the attempt limit. */
export async function rewriteLifeElderQueue(selection: LifeElderRewriteSelection = {}): Promise<LifeElderRewriteResult> {
  const held = await stageLifeElderRewriteQueue();
  const rewriteSummary: LifeElderRewriteResult = { held, rewritten: 0, errors: [] };
  for (let attempt = 0; attempt < LIFE_ELDER_REWRITE_DAILY_LIMIT; attempt++) {
    const reservation = await reserveLifeElderRewrite(selection);
    if (!reservation) {
      return rewriteSummary;
    }

    try {
      const candidate = await generateLifeElderCandidate({ chapter: reservation.source.chapter, series: reservation.source.series });
      await persistLifeElderCandidate({ reservation, candidate });
      rewriteSummary.rewritten++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      rewriteSummary.errors.push({ chapterId: reservation.chapterId, message });
      await withReservedTransaction(async connection => {
        await connection.execute(sql`update life_elder_rewrites set state='pending' where chapter_id=${reservation.chapterId} and state='generating' and claimed_at::text=${reservation.claimToken}`);
        await connection.execute(sql`update videos set meta=meta||jsonb_build_object('elderRewriteState','pending') where chapter_id=${reservation.chapterId}
          and exists (select 1 from life_elder_rewrites q where q.chapter_id=${reservation.chapterId} and q.state='pending')`);
      });
    }
  }

  return rewriteSummary;
}
