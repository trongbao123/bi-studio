import { eq } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { videos } from "@/db/schema";
import {
  YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_RECONCILE_PREFIX, YOUTUBE_UPLOAD_SCHEDULED_STATUS,
} from "@/lib/constants/youtube-upload.constant";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";

/** Những gì lượt đăng đã làm được trên YouTube và trong DB; người đăng ghi dần vào đây. */
export interface UploadReceipt {
  /** Cột cần lưu cho video dài vừa upload; trống nghĩa là YouTube chưa nhận video. */
  row?: PgUpdateSetSource<typeof videos> & { youtubeVideoId: string };
  /** `row` đã nằm trong DB. */
  saved?: boolean;
}

/** Đầu vào ghi nhận một lượt đăng lỗi. */
export interface PublicationFailure {
  /** Video đang đăng. */
  videoId: number;
  /** Tiến độ upload của lượt này. */
  receipt: UploadReceipt;
  /** Câu lỗi. */
  message: string;
  /** Lỗi do kênh hết đăng nhập: chủ kênh phải kết nối lại. */
  needsReconnect: boolean;
}

interface VideoWrite {
  videoId: number;
  patch: PgUpdateSetSource<typeof videos>;
}

const UPLOAD_ERROR_LIMIT = 1000;

const ALERT_ERROR_LIMIT = 300;

const PUBLISHED_VIDEO_STATUS = "published" as const;

async function tryWriteVideo({ videoId, patch }: VideoWrite): Promise<boolean> {
  try {
    await db().update(videos).set(patch).where(eq(videos.id, videoId));

    return true;
  } catch (error) {
    console.warn(`⚠ Video #${videoId}: không ghi được trạng thái đăng — ${error instanceof Error ? error.message : error}`);

    return false;
  }
}

async function settleFailedUpload({ videoId, receipt, message }: PublicationFailure): Promise<string> {
  const uploadError = message.slice(0, UPLOAD_ERROR_LIMIT);
  const uploaded = receipt.row;
  if (!uploaded) {
    const patch = { uploadStatus: YOUTUBE_UPLOAD_FAILED_STATUS, uploadError };
    await tryWriteVideo({ videoId, patch });

    return "Video vẫn sẵn sàng để đăng tay";
  }

  const link = `youtu.be/${uploaded.youtubeVideoId}`;
  const published = { status: PUBLISHED_VIDEO_STATUS, uploadStatus: YOUTUBE_UPLOAD_SCHEDULED_STATUS, uploadError } as const;
  const unsavedColumns = receipt.saved ? {} : uploaded;
  const patch = { ...unsavedColumns, ...published };
  const kept = await tryWriteVideo({ videoId, patch });
  if (receipt.saved || kept) {
    return `Video ĐÃ lên ${link} — KHÔNG đăng lại, chỉ kiểm danh sách phát và thumbnail`;
  }

  const reconcile = `${YOUTUBE_UPLOAD_RECONCILE_PREFIX} ${link} (${uploadError})`;
  const marker = { uploadError: reconcile.slice(0, UPLOAD_ERROR_LIMIT) };
  await tryWriteVideo({ videoId, patch: marker });

  return `Video ĐÃ lên ${link} nhưng chưa lưu được vào hệ thống — KHÔNG đăng lại, cần đối soát`;
}

/**
 * Ghi trạng thái sau lượt đăng lỗi mà không mở đường đăng lại một video đã nằm trên YouTube, rồi báo chủ kênh.
 * @param failure - video, tiến độ upload và lỗi
 * @remarks Không ném vì DB: người gọi còn phải đóng tiến độ lượt đăng.
 */
export async function recordPublicationFailure(failure: PublicationFailure): Promise<void> {
  const advice = await settleFailedUpload(failure);
  const reason = escapeHtml(failure.message.slice(0, ALERT_ERROR_LIMIT));
  const reconnect = failure.needsReconnect ? "Vào web bấm “Kết nối YouTube” lại.\n" : "";
  const link = `${WEB_URL}/videos/${failure.videoId}`;
  const alert = `⚠️ <b>Tự đăng YouTube lỗi</b> video #${failure.videoId}\n${reason}\n${reconnect}${advice} 👉 ${link}`;
  await notify(alert);
}
