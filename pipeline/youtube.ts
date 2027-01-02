import { elderManualPublication } from "@/lib/story/life-elder-publication";
import { YOUTUBE_UPLOAD_RESERVED_STATUS, YOUTUBE_UPLOAD_UNRESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import { hasLifeElderRewriteHold, hasLifeElderVideoPublicationHold } from "@/lib/story/life-elder-hold";
import { passesPublicationReview, PUBLICATION_REVIEW_REQUIRED } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { companionMeta, publishCompanionShort, queueCompanion } from "./companion-short";
import { addToSeriesPlaylist, playlistUrl } from "./playlist";
import { readFile, stat } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos, type VideoMeta } from "@/db/schema";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { requiresEditorApproval } from "@/lib/radio-editor/publication";
import { accessToken, channelOfVideo, cleanTags, getYoutubeAuth, noAngle, YoutubeAuthError } from "@/lib/youtube";
import { recordYoutubeUnits } from "@/lib/yt-units";
import { aiDisclosedStatus } from "@/lib/youtube-status";
import { CrewRecorder, runUrl } from "./crew";
import { Tracker } from "./progress";
import { isLifeStory } from "@/lib/story/life";
import { METADATA_HOLD_REASON } from "@/lib/story/metadata-hold";
import { RadioMediaFile } from "@/lib/radio-editor/enums/RadioMediaFile.enum";
import { keepOrNextSlot } from "./schedule";
import { DETECTIVE_OWNER_ONLY_MESSAGE, isDetectiveStory } from "@/lib/detective/detective-story";
import { TRUE_LIFE_OWNER_ONLY_MESSAGE } from "@/lib/story/constants/true-life.constant";
import { hasOwnRenderer, isFootballStory, type StoryOwner } from "@/lib/football/football-story";
import { FOOTBALL_OWNER_ONLY_MESSAGE, FOOTBALL_PUBLISH_EXPIRED_MESSAGE } from "@/lib/football/constants/publication.constant";
import { footballTags } from "@/lib/football/youtube-meta";
import { videoOwnerColumns } from "@/lib/video-owner-columns";
import { publicationBlockReason } from "./football-publication";
import { announceFootballOverdue } from "./football-edition-deadline";
import { isAwaitingUploadReconcile } from "@/lib/youtube-reconcile";
import { recordPublicationFailure, type UploadReceipt } from "./youtube-publication-failure";
import { PublicationStateUnrecorded } from "./youtube-publication-unrecorded";
import { markUploadInFlight, unclaimedUpload, writeUploadState } from "./youtube-upload-state";
import { transferVideo } from "./youtube-upload-transfer";
import { YoutubeUploadUncertain } from "./youtube-upload-uncertain";
import { YoutubeUploadClaimed } from "./youtube-upload-claimed";
import { DEFAULT_THUMB, pickBestThumb, type ThumbId, type ThumbScores } from "./thumb-plan";
import { scoreThumbnail } from "./vidiq";

/** publishAt = null: đăng công khai ngay. */
export class YoutubeUploadNotStarted extends Error {}

export type Upload = { file: string; title: string; description: string; tags: string[]; publishAt: Date | null };

/** Ghi vai channel-manager vào crew_jobs (spec §6) — một bản dùng chung cho mọi bộ truyện gọi `publishToYoutube`. */
const recorder = new CrewRecorder();

type BeforeTransfer = () => Promise<() => Promise<void>>;

/** Upload resumable: xin URL phiên rồi PUT cả file (stream, không nạp vào RAM). Trả id video YouTube. */
export async function uploadVideo(token: string, u: Upload, beforeTransfer?: BeforeTransfer) {
  const size = (await stat(u.file)).size;
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4",
      "X-Upload-Content-Length": String(size),
    },
    body: JSON.stringify({
      // 24 = Entertainment.
      snippet: { title: u.title.slice(0, 100), description: u.description.slice(0, 5000), tags: u.tags, categoryId: "24", defaultLanguage: "vi" },
      // Lên lịch: để riêng tư tới đúng giờ thì YouTube tự công khai; không có lịch thì công khai ngay.
      // Nhãn "nội dung đã chỉnh sửa/tổng hợp" bắt buộc với giọng đọc + ảnh AI (aiDisclosedStatus).
      status: aiDisclosedStatus(u.publishAt ? { privacyStatus: "private", publishAt: u.publishAt.toISOString() } : { privacyStatus: "public" }),
    }),
  });
  if (init.ok) await recordYoutubeUnits("videoUpload");
  const location = init.headers.get("location");
  if (!init.ok || !location) throw new YoutubeUploadNotStarted(`YouTube từ chối upload: ${init.status} ${(await init.text()).slice(0, 300)}`);

  const release = await beforeTransfer?.();
  try {
    return await transferVideo({ location, token, file: u.file, size });
  } finally {
    await release?.();
  }
}

export async function setThumbnail(token: string, videoId: string, file: string) {
  const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" },
    body: new Uint8Array(await readFile(file)),
  });
  await recordYoutubeUnits("thumbnailSet");
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
}

/**
 * Chấm từng phương án thumbnail bằng vidIQ rồi chọn điểm cao nhất. vidIQ chỉ chấm được ảnh đang đặt trên YouTube
 * (không nhận URL ngoài) → đặt lần lượt từng ảnh lên video, đợi YouTube cập nhật, cho vidIQ chấm; cuối cùng người gọi đặt ảnh thắng.
 * Không chấm được / lỗi → phương án (a). Không bao giờ ném lỗi. Tốn thêm 50 unit YouTube / phương án.
 */
export async function chooseThumbnail(_videoId: number, ytId: string, title: string, thumbs: { id: ThumbId; file: string }[], track: Tracker) {
  const scores: ThumbScores = {};
  const auth = await getYoutubeAuth(await channelOfVideo(_videoId)).catch(() => null);
  const token = auth ? await accessToken(auth.refreshToken).catch(() => null) : null;
  // Không có khoá vidIQ thì không chấm được: khỏi đặt từng ảnh lên video (50 unit + 25 giây mỗi ảnh) — kết quả vẫn là phương án (a).
  if (token && thumbs.length > 1 && process.env.VIDIQ_API_KEY) {
    for (const t of thumbs) {
      try {
        await setThumbnail(token, ytId, t.file);
        await new Promise((r) => setTimeout(r, THUMB_SETTLE_MS));
        scores[t.id] = await scoreThumbnail({ videoId: ytId, title });
      } catch (e) {
        scores[t.id] = null;
        track.warn("youtube", `Không chấm được thumbnail ${t.id.toUpperCase()}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }
  const chosen = pickBestThumb(scores, thumbs.map((t) => t.id));
  track.log("youtube", `Điểm thumbnail vidIQ: ${thumbs.map((t) => `${t.id.toUpperCase()}=${scores[t.id] ?? "?"}`).join(", ")} → dùng ${chosen.toUpperCase()}`);
  console.log(`  Điểm thumbnail vidIQ: ${JSON.stringify(scores)} → ${chosen.toUpperCase()}`);
  const file = (thumbs.find((t) => t.id === chosen) ?? thumbs.find((t) => t.id === DEFAULT_THUMB) ?? thumbs[0]).file;
  return { file, scores: { a: scores.a ?? null, b: scores.b ?? null, c: scores.c ?? null, chosen } };
}

/** Đợi sau khi đặt thumbnail để YouTube kịp cập nhật ảnh trước khi vidIQ đọc. */
const THUMB_SETTLE_MS = 25_000;

const slot = (d: Date) =>
  d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Check QC before reserving an upload slot. The uploader checks the retained export again before dispatch. */
export async function autoPublishEligible(videoId: number, currentQc?: typeof videos.$inferSelect.qc) {
  if (!process.env.GITHUB_ACTIONS) return false;

  const rows = await db()
    .select({ ytId: videos.youtubeVideoId, manualPublication: elderManualPublication, autoPublish: series.autoPublish, episodeChapters: series.episodeChapters, meta: videos.meta, genre: series.genre, channel: series.channel, qc: videos.qc, assets: videos.assets, uploadError: videos.uploadError })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  const row = rows.at(0);
  if (!row) {
    return false;
  }

  const { manualPublication, meta } = row;
  const ownerMarks = [manualPublication, meta?.elderRewriteState, meta?.slimRewriting, meta?.metadataIssues?.length, meta?.trueLife];
  const requiresOwnerPublication = ownerMarks.some(Boolean);
  if (requiresOwnerPublication || isAwaitingUploadReconcile(row.uploadError)) {
    return false;
  }

  if (hasOwnRenderer(row)) {
    return false;
  }

  // Chế độ tập: video chương chỉ là nguyên liệu, chỉ tập (meta.compilation.episode) mới đăng.
  if (row.episodeChapters > 0 && !meta?.compilation?.episode) return false;
  if (requiresEditorApproval(row)) return false;

  const qc = currentQc === undefined ? row.qc : currentQc;
  const assetId = row.assets?.[RadioMediaFile.Long];
  const { pass: passScore } = await loadQcThresholds();
  if (!passesPublicationReview({ qc, assetId, passScore })) return false;

  return Boolean(row.autoPublish && !row.ytId && (await getYoutubeAuth(row.channel)));
}

export { cleanTags };

/** Files and retained export identity supplied by the reserved publishing worker. */
interface YoutubePublicationFiles {
  /** Explicit channel-owner publish command for this reserved export. */
  ownerPublication?: true;
  /** Local long-form export. */
  long: string;
  /** Asset that QC approved. */
  longAssetId: number;
  /** Optional companion clip. */
  short?: string | boolean;
  /** Selected thumbnail. */
  thumb?: string;
  /** Complete set available for thumbnail selection. */
  thumbs?: { id: ThumbId; file: string }[];
}

function warnUnrecorded(error: unknown) {
  const reason = error instanceof Error ? error.message : error;
  console.warn("⚠ Không ghi được tiến độ lượt đăng:", reason);
}

interface UploadAnnouncement {
  videoId: number;
  youtubeId: string;
  title: string;
  publishAt: Date | null;
  job: Awaited<ReturnType<CrewRecorder["start"]>>;
}

async function announceUpload({ videoId, youtubeId, title, publishAt, job }: UploadAnnouncement): Promise<void> {
  const headline = publishAt ? "Đã lên lịch đăng" : "Đã đăng công khai";
  const when = publishAt ? `📅 ${slot(publishAt)}\n` : "";
  const link = `youtu.be/${youtubeId}`;
  await job.done({ summary: `${headline}: ${link}` });

  const message = `📺 <b>${headline} YouTube</b>\n${escapeHtml(title)}\n${when}https://${link}\n👉 ${WEB_URL}/videos/${videoId}`;
  await notify(message);
}

interface UploadRun {
  videoId: number;
  receipt: UploadReceipt;
}

function markBeforeTransfer({ videoId, receipt }: UploadRun): BeforeTransfer {
  const mark = async () => {
    const release = await markUploadInFlight(videoId);

    receipt.marked = true;

    return release;
  };

  return mark;
}

interface UploadFailure extends UploadRun {
  error: unknown;
  message: string;
  track: Tracker;
  job: Awaited<ReturnType<CrewRecorder["start"]>>;
}

async function yieldClaimedUpload({ error, job }: Pick<UploadFailure, "error" | "job">): Promise<void> {
  if (error instanceof YoutubeUploadClaimed) {
    await job.fail(error).catch(warnUnrecorded);
    throw error;
  }
}

async function settleUploadError({ videoId, receipt, error, message, track, job }: UploadFailure): Promise<void> {
  const needsReconnect = error instanceof YoutubeAuthError;
  const outcomeUnknown = error instanceof YoutubeUploadUncertain;
  const failure = { videoId, receipt, message, needsReconnect, outcomeUnknown };
  const { unrecorded, claimed } = await recordPublicationFailure(failure);
  if (claimed) {
    await yieldClaimedUpload({ error: new YoutubeUploadClaimed(`Video #${videoId} đang được một lượt khác đăng — lượt này dừng.`, { cause: error }), job });
  }

  await track.flush().catch(warnUnrecorded);
  await job.fail(error).catch(warnUnrecorded);
  if (unrecorded) {
    throw new PublicationStateUnrecorded(`Chưa ghi được trạng thái đăng của video #${videoId}.`, { cause: error });
  }
}

/** Persist a declined reservation before the renderer completes. */
interface ReservedUploadCheck {
  /** Current video that owns the upload reservation. */
  video: typeof videos.$inferSelect;
  /** Explicit owner action authorizing a replacement export. */
  ownerPublication?: true;
}

async function assertContentPublishable({ video, ownerPublication }: ReservedUploadCheck): Promise<void> {
  const [owner] = await db().select(videoOwnerColumns).from(videos).where(eq(videos.id, video.id));
  if (!owner) {
    return;
  }

  const blockReason = await publicationBlockReason({ chapterId: video.chapterId, ...owner });
  if (blockReason === FOOTBALL_PUBLISH_EXPIRED_MESSAGE) {
    await announceFootballOverdue({ chapterId: video.chapterId, videoId: video.id });
  }

  if (blockReason) {
    throw new Error(blockReason);
  }

  if (!ownerPublication && isFootballStory(owner)) {
    throw new Error(FOOTBALL_OWNER_ONLY_MESSAGE);
  }

  if (!ownerPublication && isDetectiveStory(owner)) {
    throw new Error(DETECTIVE_OWNER_ONLY_MESSAGE);
  }

  if (!ownerPublication && video.meta?.trueLife) {
    throw new Error(TRUE_LIFE_OWNER_ONLY_MESSAGE);
  }
}

/** Release declined reservations while preserving their rendered assets and status. */
async function retainUploadReservation({ video: v, ownerPublication }: ReservedUploadCheck): Promise<boolean> {
  const reservation = unclaimedUpload(v.id);
  try {
    await assertContentPublishable({ video: v, ownerPublication });
    if (v.meta?.slimRewriting || await hasLifeElderRewriteHold(v.chapterId)) {
      throw new Error("Chương đang giữ viết lại, bỏ qua đăng video cùng chương.");
    }
    if (!ownerPublication && v.meta?.elderRewriteState) {
      throw new Error("Video viết lại chờ chủ kênh đăng tay.");
    }
    if (!ownerPublication && v.meta?.metadataIssues?.length) {
      throw new Error(`${METADATA_HOLD_REASON} — chỉ đăng khi chủ kênh tự bấm Đăng.`);
    }
    if (await hasLifeElderVideoPublicationHold({ videoId: v.id, ownerPublication })) {
      throw new Error("Video hoặc bản gộp đang giữ, đã thu hồi hoặc chờ chủ kênh đăng tay.");
    }
    if (requiresEditorApproval(v)) {
      throw new Error("Bản xuất cần chủ kênh duyệt.");
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await db().update(videos).set({ uploadStatus: YOUTUBE_UPLOAD_UNRESERVED_STATUS, uploadError: reason }).where(reservation);
    return false;
  }

  return true;
}

interface UploadTagSource {
  owner: StoryOwner | undefined;
  tags: string[];
  life: boolean;
  publicationChannel: string | null | undefined;
}

function uploadTags({ owner, tags, life, publicationChannel }: UploadTagSource): string[] {
  if (hasOwnRenderer(owner)) {
    return footballTags(tags);
  }

  return cleanTags(tags, life, publicationChannel);
}

function joinsSeriesPlaylist({ owner, meta }: { owner: StoryOwner | undefined; meta: VideoMeta }): boolean {
  const singleOrEpisode = !meta.compilation || Boolean(meta.compilation.episode);

  return singleOrEpisode && !isFootballStory(owner);
}

/**
 * Đăng video đã render lên YouTube theo lịch (bóng đá: công khai ngay, không khung giờ, không Short).
 * Người gọi đã "giữ chỗ" (`uploadStatus = uploading`): render sau khi `autoPublishEligible`, hoặc nút "Đăng lại". Lỗi trước khi YouTube
 * nhận video → `failed`, đăng tay được; lỗi sau đó không mở đường đăng lại (xem `recordPublicationFailure`).
 * @throws PublicationStateUnrecorded khi YouTube chưa nhận video mà DB cũng không ghi được `failed`
 * @throws YoutubeUploadClaimed khi lượt khác đã giữ video
 */
export async function publishToYoutube(videoId: number, files: YoutubePublicationFiles) {
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v) return;

  if (v.uploadStatus !== YOUTUBE_UPLOAD_RESERVED_STATUS || isAwaitingUploadReconcile(v.uploadError)) {
    return;
  }

  const canUpload = await retainUploadReservation({ video: v, ownerPublication: files.ownerPublication });
  if (!canUpload) {
    return;
  }

  const track = new Tracker(videoId, v.progress);
  track.start("youtube", { long: 1 });
  const job = await recorder.start("channel-manager", { videoId, chapterId: v.chapterId, runUrl: runUrl() });
  const receipt: UploadReceipt = {};
  try {
    if (files.longAssetId !== v.assets["long.mp4"] || !passesPublicationReview({
      qc: v.qc, assetId: files.longAssetId, passScore: (await loadQcThresholds()).pass,
    })) throw new Error(PUBLICATION_REVIEW_REQUIRED);
    if (!v.meta) throw new Error("Video chưa có tiêu đề/mô tả.");
    // Chống đăng trùng: đã có id YouTube thì không upload lại.
    if (v.youtubeVideoId) throw new Error(`Video đã có trên YouTube (youtu.be/${v.youtubeVideoId}) — không đăng lại.`);
    const channel = await channelOfVideo(videoId);
    const auth = await getYoutubeAuth(channel);
    if (!auth) throw new YoutubeAuthError(`Chưa kết nối YouTube${channel === "main" ? "" : ` cho kênh "${channel}"`} — bấm “Kết nối YouTube” trên node Đăng YouTube.`);
    const token = await accessToken(auth.refreshToken);
    const meta = v.meta;
    const [ser] = await db().select({ genre: series.genre, channel: series.channel }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(videos.id, videoId));
    const publishAt = isFootballStory(ser) ? null : await keepOrNextSlot(v.publishAt, channel);

    track.log("youtube", "Upload video dài");
    const life = isLifeStory(ser);
    const publicationChannel = meta.lifeMetadataVersion ? auth.channel : undefined;
    const tags = uploadTags({ owner: ser, tags: meta.tags, life, publicationChannel });
    const upload = { file: files.long, title: noAngle(meta.title), description: noAngle(meta.description), tags, publishAt };
    const id = await uploadVideo(token, upload, markBeforeTransfer({ videoId, receipt }));
    // Lưu id ngay: lỗi ở bước sau cũng không upload trùng lần nữa.
    const companion = publishAt && !hasOwnRenderer(ser) ? { meta: companionMeta(queueCompanion(files.longAssetId, id, tags)) } : {};

    receipt.row = { youtubeVideoId: id, youtubeUrl: `https://youtu.be/${id}`, publishAt: publishAt ?? new Date(), ...companion };
    await writeUploadState({ videoId, patch: { ...receipt.row, uploadError: null } });
    receipt.saved = true;
    track.tick("youtube", "long", `Video dài: youtu.be/${id}`);

    // Video chương tự vào danh sách phát của bộ truyện (bản gộp 5 chương cũ thì không — tránh lặp nội dung; tập ngày thì có).
    if (joinsSeriesPlaylist({ owner: ser, meta })) {
      const [ch] = await db().select({ seriesId: chapters.seriesId }).from(chapters).where(eq(chapters.id, v.chapterId));
      await addToSeriesPlaylist(ch.seriesId, id).then(
        (pl) => track.log("youtube", `Đã thêm vào danh sách phát ${playlistUrl(pl)}`),
        (e) => track.warn("youtube", `Không thêm được vào danh sách phát: ${e instanceof Error ? e.message : e}`),
      );
    }

    let thumbToSet = files.thumb;
    if (files.thumbs && files.thumbs.length > 1) {
      const picked = await chooseThumbnail(videoId, id, meta.title, files.thumbs, track);
      thumbToSet = picked.file;
      await db().update(videos).set({ meta: sql`jsonb_set(${videos.meta}, '{thumbScores}', ${JSON.stringify(picked.scores)}::jsonb)` }).where(eq(videos.id, videoId));
    }
    if (thumbToSet) {
      await setThumbnail(token, id, thumbToSet).then(
        () => track.log("youtube", "Đã đặt thumbnail"),
        (e) => track.warn("youtube", `Không đặt được thumbnail (kênh cần xác minh số điện thoại?): ${e instanceof Error ? e.message : e}`),
      );
    }

    try {
      const shorts = await publishCompanionShort(videoId);
      if (shorts.total) track.total("youtube", "short", shorts.total);
      for (const shortId of shorts.youtubeIds) track.tick("youtube", "short", `Short: youtu.be/${shortId}`);
      if (shorts.warning) track.warn("youtube", shorts.warning);
    } catch (error) {
      track.warn("youtube", `Giữ lại Short: ${error instanceof Error ? error.message : error}`);
    }

    track.finish("youtube");
    await track.flush();
    await db().update(videos).set({ status: "published", uploadStatus: "scheduled", updatedAt: new Date() }).where(eq(videos.id, videoId));
    await announceUpload({ videoId, youtubeId: id, title: meta.title, publishAt, job });
  } catch (e) {
    await yieldClaimedUpload({ error: e, job });
    const msg = e instanceof Error ? e.message : String(e);
    track.finish("youtube", "error", msg.slice(0, 500));
    await settleUploadError({ videoId, receipt, error: e, message: msg, track, job });
  }
}
