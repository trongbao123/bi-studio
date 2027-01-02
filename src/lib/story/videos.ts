import { OWNER_REWRITE_LEASE_MINUTES, OWNER_REWRITE_LOCK_NAMESPACE } from "./constants/owner-feedback.constant";
import { currentElderReviewCopy } from "./life-elder-review-copy";
import { approvalBlockedReason } from "./history";
import { LIFE_ELDER_RENDER_FAILED_STATUS, LIFE_ELDER_UNCLAIMED_STATUS, LIFE_ELDER_ASSET_LOCK_NAMESPACE, LIFE_ELDER_REWRITE_QUEUE_LOCK } from "./constants/life-elder-rewrite.constant";
import { LifeElderRewriteState } from "./enums/LifeElderRewriteState.enum";
import { ChapterVideoStatus } from "./enums/ChapterVideoStatus.enum";
import { and, eq, lte, sql } from "drizzle-orm";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { db } from "@/db";
import { chapters, series, videos, type VideoMeta } from "@/db/schema";
import { newVideoFormat } from "./visual-format";
import { canResumeDetective, DETECTIVE_DISPATCH_MESSAGE, isDetectiveStory } from "@/lib/detective/detective-story";
import { hasOwnRenderer } from "@/lib/football/football-story";
import { isAwaitingWebText } from "@/lib/web-text/records";
import { withReservedTransaction } from "@/db/transaction";
import { metaWithoutKeysSql } from "@/../pipeline/video-meta";

/**
 * Bỏ cờ `slimRewriting` của video đang giữ của lượt viết lại cũ.
 * Trả id video được nhả, hoặc null khi chương không có video nào đang giữ.
 */
async function releaseHeldRewrite(chapterId: number, connection = db()): Promise<number | null> {
  const released = await connection
    .update(videos)
    .set({ meta: metaWithoutKeysSql(["slimRewriting"]) })
    .where(and(eq(videos.chapterId, chapterId), sql`${videos.meta}->>'slimRewriting' = 'true'`, sql`${videos.meta}->>'elderRewriteState' is null and ${videos.meta}->>'ownerFeedbackSuperseded' is distinct from 'true'`))
    .returning({ id: videos.id });
  return released[0]?.id ?? null;
}

/** Explicit owner intent is required to release a completed elder rewrite. */
interface QueueVideoApproval {
  /** Set only by the owner approval action. */
  ownerApproval: true;
}

/**
 * Đưa video của chương vào hàng dựng và báo GitHub Actions render (không có GH_TOKEN thì job hằng ngày sẽ nhặt).
 * Bản tuổi già tạo video thay thế sau duyệt tay, giữ nguyên release gốc; yêu cầu lặp trả cùng ID thay thế.
 */
export async function queueVideo(chapterId: number, _approval: QueueVideoApproval) {
  const approvedVideo = await queueOwnerApprovedChapter(chapterId);
  if (approvedVideo.dispatchRequired && approvedVideo.isDetective) {
    await dispatchDetective(approvedVideo.videoId);

    return approvedVideo.videoId;
  }

  if (approvedVideo.dispatchRequired && !(await studioAiPaused().catch(() => true))) await dispatchRender(approvedVideo.videoId);

  return approvedVideo.videoId;
}

interface ApprovedChapter {
  chapterId: number;
  connection: ReturnType<typeof db>;
}

async function queueReleasedOrNewVideo({ chapterId, connection }: ApprovedChapter): Promise<QueuedVideo> {
  const releasedId = await releaseHeldRewrite(chapterId, connection);
  if (releasedId !== null) {
    return { videoId: releasedId, dispatchRequired: true };
  }

  return insertQueuedVideo(chapterId, connection);
}

/**
 * Chọn định dạng hình theo bộ truyện lúc chương vào hàng dựng.
 * Chương bóng đá và trinh thám chỉ giữ một video và không bao giờ gọi bộ dựng chung;
 * trinh thám gọi bộ dựng 2D riêng, bóng đá chưa gọi gì.
 */
async function insertQueuedVideo(chapterId: number, connection = db()): Promise<QueuedVideo> {
  // Bỏ duyệt không xoá video cũ; video thay thế phải mang lại dấu chuyện có thật để không tự đăng và còn danh sách nguồn.
  const markedVideo = sql`select marked.meta->'trueLife' from videos marked where marked.chapter_id=${chapterId} and marked.meta ? 'trueLife' order by marked.id desc limit 1`;
  const trueLifeMark = sql<VideoMeta["trueLife"] | null>`(${markedVideo})`;
  const [owner] = await connection.select({ channel: series.channel, genre: series.genre, trueLife: trueLifeMark, elderHeld: sql<boolean>`exists (select 1 from videos held where held.chapter_id=${chapterId} and held.meta->>'slimRewriting'='true' and held.meta->>'elderRewriteState' in ('pending','generating','awaiting_approval','conflict','failed'))` })
    .from(chapters).innerJoin(series, eq(chapters.seriesId, series.id)).where(eq(chapters.id, chapterId));
  if (!owner) {
    throw new Error(`Không tìm thấy bộ truyện của chương ${chapterId}.`);
  }

  if (owner.elderHeld) {
    throw new Error("Truyện đang chờ viết lại hoặc chờ chủ kênh duyệt bản tuổi già.");
  }

  const ownRenderer = hasOwnRenderer(owner);
  const isDetective = isDetectiveStory(owner);
  const [existing] = ownRenderer ? await connection.select({ id: videos.id }).from(videos).where(eq(videos.chapterId, chapterId)) : [];
  if (existing) {
    const dispatchRequired = isDetective && await requeueDetective(existing.id, connection);

    return { videoId: existing.id, dispatchRequired, isDetective };
  }

  const visualFormat = newVideoFormat(owner);
  const { trueLife } = owner;
  const inherited = trueLife ? { meta: { trueLife } as VideoMeta } : {};
  const [v] = await connection.insert(videos).values({ chapterId, visualFormat, ...inherited }).returning({ id: videos.id });

  return { videoId: v.id, dispatchRequired: isDetective || !ownRenderer, isDetective };
}

/**
 * Xếp lại video trinh thám hỏng, còn chờ hoặc treo. Máy vừa nhận hoặc vừa ghi thêm giữa lúc đọc và lúc ghi thì để yên.
 * @param videoId - video của chương
 * @param connection - kết nối của giao dịch duyệt
 * @returns true nếu đã xếp lại và phải gọi máy dựng
 */
async function requeueDetective(videoId: number, connection: ReturnType<typeof db>): Promise<boolean> {
  const { status, updatedAt, uploadStatus, youtubeVideoId } = videos;
  const [video] = await connection.select({ status, updatedAt, uploadStatus, youtubeVideoId }).from(videos).where(eq(videos.id, videoId));
  if (!canResumeDetective(video)) {
    return false;
  }

  // Cột chính xác tới micro giây, Date chỉ tới mili giây.
  const lastSeen = new Date(video.updatedAt.getTime() + 1);
  const requeued = await connection.update(videos)
    .set({ status: ChapterVideoStatus.Queued, error: null, updatedAt: new Date() })
    .where(and(eq(videos.id, videoId), eq(videos.status, video.status), lte(videos.updatedAt, lastSeen)))
    .returning({ id: videos.id });

  return requeued.length > 0;
}

/**
 * Gọi bộ dựng 2D của kênh trinh thám.
 * @param videoId - video đang ở hàng chờ
 * @throws Error khi AI đang tạm ngưng, thiếu token hoặc GitHub từ chối; video vẫn ở hàng chờ
 */
async function dispatchDetective(videoId: number): Promise<void> {
  const isPaused = await studioAiPaused().catch(() => true);
  const isSent = !isPaused && await dispatch("detective.yml", videoId).catch((error: unknown) => {
    console.warn("Chưa gọi được detective.yml:", error);

    return false;
  });
  if (!isSent) {
    throw new Error(DETECTIVE_DISPATCH_MESSAGE);
  }
}

/**
 * Bắn render một video; video còn chờ chữ từ browser thì để hàng đợi, xong chữ mới bắn.
 * @param videoId - video
 * @returns true nếu GitHub đã nhận lệnh
 */
export async function dispatchRender(videoId: number) {
  const isAwaiting = await isAwaitingWebText({ videoId });
  if (isAwaiting) {
    return false;
  }

  return dispatch("render.yml", videoId);
}

/** Đăng lại YouTube từ file đã render (workflow publish.yml). */
export function dispatchPublish(videoId: number) {
  return dispatch("publish.yml", videoId);
}

/** Lệnh CLI của pipeline (render.ts) chạy trên GitHub Actions, vd "historyscript:9", "factcheck:120". */
export function dispatchCommand(command: string) {
  return dispatch("render.yml", command);
}

/** Quét xu hướng YouTube (render.yml với video_id = "trends"). */
export function dispatchTrends() {
  return dispatch("render.yml", "trends");
}

async function dispatch(workflow: string, videoId: number | string) {
  const token = process.env.GH_TOKEN;
  const repo = process.env.GH_REPO;
  if (!token || !repo || process.env.GITHUB_ACTIONS) return false;
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify({ ref: "main", inputs: { video_id: String(videoId) } }),
  });
  if (!res.ok) throw new Error(`Không gọi được GitHub Actions: ${res.status} ${await res.text()}`);
  return true;
}


/** Video ở hàng dựng; bản thay thế tuổi già chỉ tạo một lần và giữ nguyên mọi release cũ. */
interface QueuedVideo {
  /** Video mới, hoặc video lượt duyệt trước đã tạo. */
  videoId: number;
  /** Video mới hoặc dựng lại của bộ dựng chung thì phải gọi render. */
  dispatchRequired: boolean;
  /** Video kênh trinh thám: gọi bộ dựng 2D thay cho render chung. */
  isDetective?: boolean;
}

/** Serialize chapter approval with feedback rewrites and preserve frozen elder video evidence. */
async function queueOwnerApprovedChapter(chapterId: number): Promise<QueuedVideo> {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    await connection.execute(sql`select id from chapters where id=${chapterId} for update`);
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},${chapterId}::integer)`);
    const conflicts = await connection.execute(sql`select 1 where not pg_try_advisory_xact_lock(${OWNER_REWRITE_LOCK_NAMESPACE}::integer,${chapterId}::integer) or exists (select 1 from app_settings where key=${`ownerRewriteClaim:${chapterId}`} and updated_at >= now()-make_interval(mins => ${OWNER_REWRITE_LEASE_MINUTES}::integer))`);
    if (conflicts.length) {
      throw new Error("AI đang viết lại theo góp ý. Vui lòng duyệt sau khi hoàn tất.");
    }

    const jobs = await connection.execute(sql`select q.state,c.status,c.title,c.content,c.fact_issues,s.genre,s.channel,
      q.source_version->'approvedChapterVersion' = (to_jsonb(c)-'status'-'created_at'-'updated_at') as "sameApprovedVersion"
      from life_elder_rewrites q join chapters c on c.id=q.chapter_id join series s on s.id=c.series_id where q.chapter_id=${chapterId} for update of q`);
    if (!jobs.length) {
      await connection.update(chapters).set({ status: "approved", updatedAt: new Date() }).where(eq(chapters.id, chapterId));
      const queued = await queueReleasedOrNewVideo({ chapterId, connection });

      return queued;
    }

    const job = jobs[0];
    if (!job.content) {
      throw new Error("Chương chưa có nội dung.");
    }

    const approvalBlock = approvalBlockedReason({ factIssues: job.fact_issues });
    if (approvalBlock) {
      throw new Error(approvalBlock);
    }

    await connection.execute(sql`select id from videos where chapter_id=${chapterId} order by id for update`);
    const reuseApprovedReplacement = job.state === LifeElderRewriteState.Approved && Boolean(job.sameApprovedVersion) && job.status === LifeElderRewriteState.Approved;
    if (reuseApprovedReplacement) {
      const replacements = await connection.execute(sql`select v.id,v.status from videos v join life_elder_rewrites q on q.chapter_id=v.chapter_id
        where q.chapter_id=${chapterId} and (v.id::text=q.source_version->>'replacementVideoId'
          or (not (q.source_version ? 'replacementVideoId') and v.meta->>'elderRewriteState'='approved'))
          and v.meta->>'slimRewriting' is distinct from 'true' order by v.id desc limit 1`);
      if (!replacements.length) {
        throw new Error("Không tìm thấy video thay thế đã được chủ kênh duyệt.");
      }

      const videoId = Number(replacements[0].id);
      const retry = replacements[0].status === LIFE_ELDER_RENDER_FAILED_STATUS;
      if (retry) {
        await connection.update(videos).set({ status: LIFE_ELDER_UNCLAIMED_STATUS, error: null, updatedAt: new Date() }).where(eq(videos.id, videoId));
      }

      return { videoId, dispatchRequired: retry };
    }

    const canReleaseRewrite = job.state === LifeElderRewriteState.AwaitingApproval || job.state === LifeElderRewriteState.Approved;
    if (!canReleaseRewrite) {
      throw new Error("Chỉ chủ kênh được nhả truyện sau khi viết lại xong và duyệt chương.");
    }

    const held = await connection.execute(sql`select id from videos where chapter_id=${chapterId} order by id for update`);
    if (!held.length) {
      throw new Error("Không còn video gốc để nhả hàng chờ.");
    }

    const changedEvidence = await connection.execute(sql`select chapter_id from life_elder_rewrites q where q.chapter_id=${chapterId} and q.state='awaiting_approval'
      and q.source_version->'approvalVideos' is distinct from
        (select jsonb_agg(to_jsonb(v) order by v.id) from videos v where v.chapter_id=${chapterId})`);
    if (changedEvidence.length) {
      throw new Error("Tài sản video đã đổi sau khi viết lại; giữ bản hiện tại để chủ kênh kiểm tra.");
    }

    const primaryVideoId = Number(held[0].id);
    const [primary] = await connection.select().from(videos).where(eq(videos.id, primaryVideoId));
    const evidence = primary.meta?.elderReviewCopy;
    const title = String(job.title);
    const reviewed = currentElderReviewCopy({ title, content: String(job.content), evidence });
    const legacyDescription = evidence ? "" : primary.meta?.description ?? "";
    const replacementMeta = {
      title, description: legacyDescription, ...reviewed, elderReviewCopy: reviewed ? evidence : undefined,
      tags: [], shortTitle: "", shortDescription: "",
      trueLife: primary.meta?.trueLife,
      elderRewriteState: LifeElderRewriteState.Approved,
    };
    const replacementOwner = { channel: String(job.channel), genre: String(job.genre) };
    const visualFormat = newVideoFormat(replacementOwner);
    const [replacement] = await connection.insert(videos).values({ chapterId, visualFormat, meta: replacementMeta }).returning({ id: videos.id });
    await connection.execute(sql`update videos set status='held',meta=coalesce(meta,'{}'::jsonb)||jsonb_build_object('elderRewriteState','superseded','slimRewriting',true)
      where chapter_id=${chapterId} and id<>${replacement.id}`);
    await connection.update(chapters).set({ status: LifeElderRewriteState.Approved, updatedAt: new Date() }).where(eq(chapters.id, chapterId));
    await connection.execute(sql`update life_elder_rewrites set source_version=source_version||jsonb_build_object('revokedReplacementVideoIds',
      coalesce(source_version->'revokedReplacementVideoIds','[]'::jsonb)||jsonb_build_array(source_version->'replacementVideoId'))
      where chapter_id=${chapterId} and source_version ? 'replacementVideoId'
      and not coalesce(source_version->'revokedReplacementVideoIds','[]'::jsonb) @> jsonb_build_array(source_version->'replacementVideoId')`);
    await connection.execute(sql`update life_elder_rewrites q set state='approved',
      source_version=source_version||jsonb_build_object('replacementVideoId',${replacement.id}::integer,
        'approvedChapterVersion',(select to_jsonb(c)-'status'-'created_at'-'updated_at' from chapters c where c.id=${chapterId}))
      where chapter_id=${chapterId}`);

    return { videoId: replacement.id, dispatchRequired: true };
  });
}
