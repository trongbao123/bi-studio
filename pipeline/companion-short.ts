import { elderManualPublication } from "@/lib/story/life-elder-publication";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos, type VideoMeta } from "@/db/schema";
import { passesPublicationReview, PUBLICATION_REVIEW_REQUIRED } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { companionPublishAt } from "@/lib/companion-schedule";
import { skipsParentReview } from "@/lib/companion-legacy";
import { pageAccessToken, publishReelAs } from "@/lib/facebook";
import { duration } from "./ffmpeg";
import { BACKFILL_PER_RUN } from "@/lib/short-backfill";
import { accessToken, channelOfVideo, getYoutubeAuth, noAngle } from "@/lib/youtube";
import { companionMetadata, planCompanionHighlights, renderCompanionHighlight } from "./companion-export";
import { downloadReleaseAsset, ensureRelease, uploadAsset } from "./release";
import { publishReviewedShort, ShortReviewHeld } from "./short-publication";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY, FOOTBALL_GENRE } from "@/lib/football/football-story";
import { uploadVideo, YoutubeUploadNotStarted } from "./youtube";

type Companion = NonNullable<VideoMeta["companionShort"]>;
type Clip = NonNullable<Companion["clips"]>[number];
const state = sql`${videos.meta}->'companionShort'`;
const sourceMatches = sql`${videos.status} IN ('ready', 'published') AND ${videos.youtubeVideoId} = ${state}->>'youtubeId' AND ${videos.assets}->>'long.mp4' = ${state}->>'sourceAssetId'`;
/** Source and current export must both permit an automatic companion; football and detective videos never get one. */
const automaticSourceAllowed = sql`NOT (${elderManualPublication}) AND NOT (${videos.meta} ? 'elderRewriteState')
  AND ${videos.meta}->>'slimRewriting' IS DISTINCT FROM 'true'
  AND (${videos.meta}->>'editorApprovalAssetId' IS NULL OR ${videos.meta}->>'editorApprovalAssetId' IS DISTINCT FROM ${videos.assets}->>'long.mp4')
  AND NOT EXISTS (SELECT 1 FROM ${chapters} JOIN ${series} ON ${series.id} = ${chapters.seriesId}
    WHERE ${chapters.id} = ${videos.chapterId} AND (${series.channel} = ${FOOTBALL_CHANNEL_KEY} OR ${series.genre} = ${FOOTBALL_GENRE} OR ${series.channel} = ${DETECTIVE_CHANNEL_KEY} OR ${series.genre} = ${DETECTIVE_GENRE}))`;
const claimable = sql`(
  (${state}->>'status' = 'queued' AND coalesce((${state}->>'retryAt')::timestamptz, now()) <= now())
  OR (${state}->>'status' = 'preparing' AND (${state}->>'startedAt')::timestamptz < now() - interval '2 hours')
)`;

/** Short đi kèm cron được tự đăng tiếp: còn nợ, khớp bản dài, và series vẫn bật tự đăng (chủ kênh tự đẩy video từ 14/12/2026). */
export const resumableCompanion = sql`${claimable} AND ${sourceMatches} AND ${automaticSourceAllowed} AND EXISTS (
  SELECT 1 FROM ${chapters} JOIN ${series} ON ${series.id} = ${chapters.seriesId}
  WHERE ${chapters.id} = ${videos.chapterId} AND ${series.autoPublish}
)`;

export function queueCompanion(sourceAssetId: number, youtubeId: string, tags?: string[]): Companion {
  return { sourceAssetId, youtubeId, tags, status: "queued" };
}

export const companionMeta = (companion: Companion) =>
  sql`jsonb_set(${videos.meta}, '{companionShort}', ${JSON.stringify(companion)}::jsonb)`;

export function companionBatchStatus(clips: Clip[]): Companion["status"] {
  if (clips.some((clip) => clip.status === "queued" || (clip.status === "published" && clip.facebookReel?.status === "queued"))) return "queued";
  if (clips.some((clip) => clip.status === "uploading" || clip.status === "reconcile" || clip.facebookReel?.status === "reconcile")) return "reconcile";
  if (!clips.length || clips.some((clip) => clip.status === "held")) return "held";
  return "published";
}

type BatchWork = {
  video: typeof videos.$inferSelect; parent: VideoMeta; companion: Companion; claim: string;
  source: () => Promise<string>; dir: string; channel: string; refreshToken: string;
  save: (aliases?: Record<string, number>, firstYoutubeId?: string) => Promise<void>;
};

async function publishHighlight(work: BatchWork, clip: Clip, index: number): Promise<void> {
  const { video, parent, companion, channel, save } = work;
  const assetName = `short-${index + 1}.mp4`;
  if (!clip.assetId) {
    const dir = path.join(work.dir, `clip-${index + 1}`);
    await mkdir(dir, { recursive: true });
    const file = await renderCompanionHighlight({ source: await work.source(), dir, parentTitle: parent.title, highlight: clip });
    const assetId = await uploadAsset(video.id, await ensureRelease(video.id, false), file, `companion-${work.claim}-${index + 1}.mp4`);
    if (!assetId) throw new Error("Chưa lưu được bản Short để QC.");
    clip.assetId = assetId;
    await save(index === 0 ? { [assetName]: assetId, "short.mp4": assetId } : { [assetName]: assetId });
  }
  const metadata = companionMetadata(parent.title, companion.youtubeId, parent.description, clip.title);
  const shortId = await publishReviewedShort({ videoId: video.id, assetId: clip.assetId, channel, title: metadata.title,
    companion: { index, sourceAssetId: companion.sourceAssetId, claim: work.claim },
    script: clip.cues.map((cue) => cue.text).join(" "),
    upload: async (file) => {
      const bearer = await accessToken(work.refreshToken);
      const publishAt = companionPublishAt(video.publishAt, index, new Date());
      clip.status = "uploading";
      clip.publishAt = publishAt.toISOString();
      await save();
      return uploadVideo(bearer, { file, title: noAngle(metadata.title), description: noAngle(metadata.description),
        tags: companion.tags ?? parent.tags, publishAt });
    },
  });
  clip.youtubeId = shortId;
  clip.status = "published";
  delete clip.error;
  await save(undefined, index === 0 ? shortId : undefined);
}

async function scheduleHistoryReel(work: BatchWork, clip: Clip, index: number): Promise<void> {
  const reel = clip.facebookReel;
  if (work.channel !== "lich-su" || clip.status !== "published" || !clip.assetId || reel?.status !== "queued") return;
  try {
    const page = await pageAccessToken(work.channel);
    const file = path.join(work.dir, `reel-${index}.mp4`);
    await downloadReleaseAsset(clip.assetId, file);
    const seconds = await duration(file);
    // Persist the ambiguous state before dispatch so a lost response cannot duplicate the Reel.
    reel.status = "reconcile";
    delete reel.error;
    await work.save();
    const published = await publishReelAs(page, file, {
      description: `${clip.title}\nXem trọn tập: https://youtu.be/${work.companion.youtubeId}`,
      seconds, scheduledAt: companionPublishAt(work.video.publishAt, index, new Date()),
    });
    reel.status = "scheduled";
    reel.id = published.videoId;
  } catch (error) {
    reel.error = String(error).slice(0, 500);
  }
  await work.save();
}

/** Claim the published parent. Interrupted external uploads require reconciliation before another dispatch. */
export async function publishCompanionShort(videoId: number): Promise<{ total: number; youtubeIds: string[]; warning?: string }> {
  const claim = randomUUID();
  const [video] = await db().update(videos)
    .set({ meta: sql`jsonb_set(${videos.meta}, '{companionShort}', ${state} || jsonb_build_object('status','preparing','claim',${claim}::text,'startedAt',now()))` })
    .where(and(eq(videos.id, videoId), claimable, sourceMatches, automaticSourceAllowed)).returning();
  const parent = video?.meta;
  const companion = parent?.companionShort;
  if (!parent || !companion) return { total: 0, youtubeIds: [] };
  const owned = and(eq(videos.id, videoId), sourceMatches, sql`${state}->>'claim' = ${claim}`);
  async function save(aliases?: Record<string, number>, firstYoutubeId?: string) {
    const [updated] = await db().update(videos).set({ meta: companionMeta(companion!),
      ...(aliases && { assets: sql`${videos.assets} || ${JSON.stringify(aliases)}::jsonb` }),
      ...(firstYoutubeId && { youtubeShortId: firstYoutubeId }),
    }).where(owned).returning({ id: videos.id });
    if (!updated) throw new Error("Bản dài hoặc lượt xử lý Short đã thay đổi.");
  }
  let dir: string | undefined;
  try {
    const legacyPublic = skipsParentReview(companion, video);
    if (!legacyPublic && !passesPublicationReview({ qc: video.qc, assetId: companion.sourceAssetId, passScore: (await loadQcThresholds()).pass })) {
      throw new ShortReviewHeld(PUBLICATION_REVIEW_REQUIRED);
    }
    const channel = await channelOfVideo(videoId);
    const auth = await getYoutubeAuth(channel);
    if (!auth) throw new Error("Chưa kết nối YouTube cho kênh.");
    dir = await mkdtemp(path.join(tmpdir(), `companion-${videoId}-`));
    const file = path.join(dir, "parent.mp4");
    let downloaded: Promise<string> | undefined;
    const source = () => downloaded ??= downloadReleaseAsset(companion.sourceAssetId, file).then(() => file);
    if (!companion.clips) {
      const highlights = await planCompanionHighlights({ videoId, sourceAssetId: companion.sourceAssetId, source: await source(), dir, title: parent.title });
      if (highlights.length < 3 || highlights.length > 4) throw new ShortReviewHeld("Chưa có đủ 3–4 trích đoạn độc lập từ bản dài.");
      companion.clips = highlights.map((highlight) => ({ ...highlight, status: "queued", ...(channel === "lich-su" && { facebookReel: { status: "queued" as const } }) }));
      await save();
    }
    const work: BatchWork = { video, parent, companion, claim, source, dir, channel, refreshToken: auth.refreshToken, save };
    for (const [index, clip] of companion.clips.entries()) {
      if (clip.status === "uploading") clip.status = "reconcile";
      if (clip.status !== "queued") {
        await scheduleHistoryReel(work, clip, index);
        continue;
      }
      try {
        await publishHighlight(work, clip, index);
      } catch (error) {
        if (error instanceof YoutubeUploadNotStarted) clip.status = "queued";
        else if (clip.youtubeId || (clip.status as Clip["status"]) === "uploading") clip.status = "reconcile";
        else clip.status = error instanceof ShortReviewHeld ? "held" : "queued";
        clip.error = String(error).slice(0, 500);
        await save();
      }
      await scheduleHistoryReel(work, clip, index);
    }
    companion.status = companionBatchStatus(companion.clips);
    companion.retryAt = new Date(Date.now() + 60 * 60_000).toISOString();
    delete companion.error;
    await save();
    return {
      total: companion.clips.length,
      youtubeIds: companion.clips.flatMap((clip) => clip.youtubeId ? [clip.youtubeId] : []),
      warning: companion.clips.find((clip) => clip.status !== "published")?.error,
    };
  } catch (error) {
    companion.status = error instanceof ShortReviewHeld ? "held" : "queued";
    companion.error = String(error).slice(0, 500);
    companion.retryAt = new Date(Date.now() + 60 * 60_000).toISOString();
    await save();
    throw error;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

export async function resumeCompanionShorts(): Promise<void> {
  const rows = await db().select({ id: videos.id }).from(videos).where(resumableCompanion)
    .orderBy(asc(videos.updatedAt)).limit(BACKFILL_PER_RUN);
  for (const { id } of rows) {
    await publishCompanionShort(id).catch((error: unknown) => console.warn(`Short #${id}:`, error));
  }
}
