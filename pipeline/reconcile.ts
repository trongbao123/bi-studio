import { and, eq, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { isFootballStory } from "@/lib/football/football-story";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import {
  YOUTUBE_RECONCILE_ABSENT_ID, YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_RECONCILE_PATTERN, YOUTUBE_UPLOAD_SCHEDULED_STATUS,
} from "@/lib/constants/youtube-upload.constant";
import { loadSecrets } from "@/lib/secrets";
import { accessToken, channelOfVideo, getYoutubeAuth } from "@/lib/youtube";
import { isAwaitingUploadReconcile, isUploadStillRunning, type ReconcileTarget } from "@/lib/youtube-reconcile";
import { recordYoutubeUnits } from "@/lib/yt-units";

const RECONCILE_ARGUMENT = /^reconcile:([1-9]\d*):([A-Za-z0-9_-]{11}|none)$/u;

const PUBLISHED_VIDEO_STATUS = "published" as const;

const RECONCILED_ABSENT_NOTE = "Đã đối soát: YouTube không có video này — đăng lại được.";

interface MarkedUpload {
  videoId: number;
  marker: string;
}

interface ClaimedVideo extends MarkedUpload, ReconcileTarget {}

interface YoutubeVideoItem {
  snippet: { channelId: string; publishedAt: string };
  status: { publishAt?: string };
}

interface MarkerSettlement extends MarkedUpload {
  patch: Partial<typeof videos.$inferInsert>;
}

async function settleMarked({ videoId, marker, patch }: MarkerSettlement) {
  const awaiting = sql`coalesce(${videos.uploadError}, '') like ${YOUTUBE_UPLOAD_RECONCILE_PATTERN}`;
  const unchanged = and(eq(videos.id, videoId), awaiting, eq(videos.uploadError, marker));
  const settled = await db().update(videos).set({ ...patch, updatedAt: new Date() }).where(unchanged).returning({ id: videos.id });
  if (!settled.length) {
    throw new Error(`Video #${videoId} vừa đổi trạng thái — chạy lại lệnh đối soát.`);
  }
}

interface VideoLookup {
  refreshToken: string;
  youtubeId: string;
}

async function fetchVideo({ refreshToken, youtubeId }: VideoLookup): Promise<YoutubeVideoItem> {
  const token = await accessToken(refreshToken);
  const headers = { Authorization: `Bearer ${token}` };
  const found = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=${youtubeId}`, { headers });

  await recordYoutubeUnits("videosList");
  if (!found.ok) {
    throw new Error(`YouTube không trả thông tin video: ${found.status}`);
  }

  const { items } = (await found.json()) as { items?: YoutubeVideoItem[] };

  const video = items?.[0];
  if (!video) {
    throw new Error(`YouTube không tìm thấy video ${youtubeId}.`);
  }

  return video;
}

async function readReleasableMarker(videoId: number): Promise<string> {
  const [row] = await db().select({ uploadError: videos.uploadError }).from(videos).where(eq(videos.id, videoId));
  const marker = row?.uploadError;
  if (!marker || !isAwaitingUploadReconcile(marker)) {
    throw new Error(`Video #${videoId} không chờ đối soát.`);
  }

  if (isUploadStillRunning(marker)) {
    throw new Error(`Video #${videoId} còn đang tải lên — đợi lượt đó kết thúc (hoặc 10 phút sau khi nó chết).`);
  }

  return marker;
}

async function readChannelVideo({ videoId, youtubeId }: ClaimedVideo): Promise<YoutubeVideoItem> {
  const channel = await channelOfVideo(videoId);
  const auth = await getYoutubeAuth(channel);
  if (!auth?.channelId) {
    throw new Error(`Kênh "${channel}" chưa kết nối YouTube đủ thông tin — kết nối lại rồi đối soát.`);
  }

  const video = await fetchVideo({ refreshToken: auth.refreshToken, youtubeId });
  if (video.snippet.channelId !== auth.channelId) {
    throw new Error(`Video ${youtubeId} không thuộc kênh "${channel}".`);
  }

  return video;
}

async function assertUnclaimedId({ videoId, youtubeId }: ReconcileTarget) {
  const clipsHoldingId = JSON.stringify([{ youtubeId }]);
  const sameId = or(
    eq(videos.youtubeVideoId, youtubeId),
    eq(videos.youtubeShortId, youtubeId),
    sql`${videos.meta}->'companionShort'->>'youtubeId' = ${youtubeId}`,
    sql`${videos.meta}->'companionShort'->'clips' @> ${clipsHoldingId}::jsonb`,
  );
  const [holder] = await db().select({ id: videos.id }).from(videos).where(and(ne(videos.id, videoId), sameId));
  if (holder) {
    throw new Error(`Video ${youtubeId} đã gắn cho video #${holder.id} — kiểm lại id trên YouTube Studio.`);
  }
}

async function announceManualSteps({ videoId, youtubeId }: ReconcileTarget) {
  const [owner] = await db()
    .select({ seriesId: series.id, genre: series.genre, channel: series.channel, meta: videos.meta })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  const inPlaylist = !owner.meta?.compilation || owner.meta.compilation.episode;
  const steps = [
    inPlaylist ? `Thêm vào danh sách phát: chạy workflow render với video_id = playlist:${owner.seriesId}` : "",
    "Đặt thumbnail trong YouTube Studio",
    isFootballStory(owner) ? "" : "Đăng Short: lượt đăng này chưa xếp Short",
  ];
  const bulletLines = steps.filter(Boolean).map((step) => `• ${step}`).join("\n");
  const link = `https://youtu.be/${youtubeId}`;
  const message = `🧾 <b>Đã đối soát</b> video #${videoId}: ${link}\nViệc còn phải làm tay:\n${escapeHtml(bulletLines)}\n👉 ${WEB_URL}/videos/${videoId}`;
  await notify(message);
}

async function recordUploaded(claimed: ClaimedVideo) {
  await assertUnclaimedId(claimed);
  const { snippet, status } = await readChannelVideo(claimed);
  const publishAt = new Date(status.publishAt ?? snippet.publishedAt);
  const uploaded = {
    youtubeVideoId: claimed.youtubeId, youtubeUrl: `https://youtu.be/${claimed.youtubeId}`, publishAt,
    status: PUBLISHED_VIDEO_STATUS, uploadStatus: YOUTUBE_UPLOAD_SCHEDULED_STATUS, uploadError: null,
  };
  await settleMarked({ ...claimed, patch: uploaded });
  await announceManualSteps(claimed);
}

/**
 * Chủ kênh chốt một video chờ đối soát: đưa id đã thấy trên YouTube, hoặc `none` để được đăng lại.
 * @param argument - `reconcile:<videoId>:<youtubeId|none>`
 * @throws Error khi sai cú pháp, hàng không chờ đối soát, lượt upload còn chạy, hoặc video không thuộc kênh
 */
export async function reconcileUpload(argument: string): Promise<void> {
  const [, id, target] = argument.match(RECONCILE_ARGUMENT) ?? [];
  if (!target) {
    throw new Error(`Lệnh đối soát sai: "${argument}" — dùng reconcile:<videoId>:<youtubeId|none>.`);
  }

  await loadSecrets(true);
  const videoId = Number(id);
  const marker = await readReleasableMarker(videoId);
  if (target === YOUTUBE_RECONCILE_ABSENT_ID) {
    const absent = { uploadStatus: YOUTUBE_UPLOAD_FAILED_STATUS, uploadError: RECONCILED_ABSENT_NOTE };
    await settleMarked({ videoId, marker, patch: absent });
  } else {
    await recordUploaded({ videoId, marker, youtubeId: target });
  }

  console.log(`✔ Đã đối soát video #${videoId}: ${target}`);
}
