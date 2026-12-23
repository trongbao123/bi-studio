import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { videos } from "@/db/schema";
import {
  YOUTUBE_RECONCILE_ABSENT_ID, YOUTUBE_RECONCILE_UNKNOWN_ID, YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_RECONCILE_PREFIX, YOUTUBE_UPLOAD_SCHEDULED_STATUS,
} from "@/lib/constants/youtube-upload.constant";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { reconcileCommand } from "@/lib/youtube-reconcile";
import { writeUploadState, type VideoWrite } from "./youtube-upload-state";

/** Những gì lượt đăng đã làm được trên YouTube và trong DB; người đăng ghi dần vào đây. */
export interface UploadReceipt {
  /** Dấu "đang tải" đã nằm trong DB. */
  marked?: boolean;
  /** Cột cần lưu cho video dài vừa upload; trống nghĩa là chưa có id video. */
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
  /** Không biết YouTube đã nhận video hay chưa. */
  outcomeUnknown: boolean;
}

/** Kết quả chốt một lượt đăng lỗi. */
export interface PublicationSettlement {
  /** Việc chủ kênh phải làm, đã viết cho tin báo. */
  advice: string;
  /** YouTube chưa nhận video nhưng DB không ghi được `failed`. */
  unrecorded?: boolean;
  /** Lượt khác đã giữ video: không ghi trạng thái, không báo. */
  claimed?: boolean;
}

interface UploadedFailure extends PublicationFailure {
  uploaded: NonNullable<UploadReceipt["row"]>;
}

const UPLOAD_ERROR_LIMIT = 1000;

const ALERT_ERROR_LIMIT = 300;

const PUBLISHED_VIDEO_STATUS = "published" as const;

async function tryWriteVideo(write: VideoWrite): Promise<boolean | undefined> {
  try {
    return await writeUploadState(write);
  } catch (error) {
    console.warn(`⚠ Video #${write.videoId}: không ghi được trạng thái đăng — ${error instanceof Error ? error.message : error}`);

    return undefined;
  }
}

interface ReconcileMark {
  videoId: number;
  detail: string;
}

async function markForReconcile({ videoId, detail }: ReconcileMark): Promise<string> {
  const marker = `${YOUTUBE_UPLOAD_RECONCILE_PREFIX} ${detail}`;
  const patch = { uploadError: marker.slice(0, UPLOAD_ERROR_LIMIT) };
  const settled = await tryWriteVideo({ videoId, patch });

  return settled ? "" : "đợi 10 phút rồi ";
}

async function settleUnknownUpload({ videoId, message }: PublicationFailure): Promise<PublicationSettlement> {
  const wait = await markForReconcile({ videoId, detail: message });
  const command = reconcileCommand({ videoId, youtubeId: YOUTUBE_RECONCILE_UNKNOWN_ID });
  const advice = `Chưa rõ YouTube đã nhận video hay chưa — KHÔNG đăng lại. Kiểm YouTube Studio, ${wait}chạy workflow render với video_id = ${command}`;

  return { advice };
}

async function settleRejectedUpload({ videoId, receipt, message }: PublicationFailure): Promise<PublicationSettlement> {
  const patch = { uploadStatus: YOUTUBE_UPLOAD_FAILED_STATUS, uploadError: message.slice(0, UPLOAD_ERROR_LIMIT) };
  const recorded = await tryWriteVideo({ videoId, patch, onlyUnclaimed: !receipt.marked });
  if (recorded === false) {
    return { advice: "", claimed: true };
  }

  if (recorded) {
    return { advice: "Video vẫn sẵn sàng để đăng tay" };
  }

  const absent = reconcileCommand({ videoId, youtubeId: YOUTUBE_RECONCILE_ABSENT_ID });
  const retry = receipt.marked
    ? `đợi 10 phút rồi chạy workflow render với video_id = ${absent}`
    : `chạy lại workflow publish với video_id = ${videoId}`;
  const advice = `YouTube CHƯA nhận video nhưng hệ thống chưa ghi được: video còn kẹt ở trạng thái đang đăng. Khi DB ổn, ${retry}`;

  return { advice, unrecorded: true };
}

async function settleUploadedVideo({ videoId, receipt, message, uploaded }: UploadedFailure): Promise<PublicationSettlement> {
  const uploadError = message.slice(0, UPLOAD_ERROR_LIMIT);
  const link = `youtu.be/${uploaded.youtubeVideoId}`;
  const published = { status: PUBLISHED_VIDEO_STATUS, uploadStatus: YOUTUBE_UPLOAD_SCHEDULED_STATUS, uploadError } as const;
  const unsavedColumns = receipt.saved ? {} : uploaded;
  const patch = { ...unsavedColumns, ...published };
  const kept = await tryWriteVideo({ videoId, patch });
  if (receipt.saved || kept) {
    return { advice: `Video ĐÃ lên ${link} — KHÔNG đăng lại, chỉ kiểm danh sách phát và thumbnail` };
  }

  const wait = await markForReconcile({ videoId, detail: `${link} (${uploadError})` });
  const command = reconcileCommand({ videoId, youtubeId: uploaded.youtubeVideoId });
  const advice = `Video ĐÃ lên ${link} nhưng chưa lưu được vào hệ thống — KHÔNG đăng lại, cần đối soát: ${wait}chạy workflow render với video_id = ${command}`;

  return { advice };
}

function settleFailedUpload(failure: PublicationFailure): Promise<PublicationSettlement> {
  const uploaded = failure.receipt.row;
  if (uploaded) {
    return settleUploadedVideo({ ...failure, uploaded });
  }

  if (failure.outcomeUnknown) {
    return settleUnknownUpload(failure);
  }

  return settleRejectedUpload(failure);
}

async function announceFailure({ videoId, message, needsReconnect, advice }: PublicationFailure & { advice: string }): Promise<void> {
  const reason = escapeHtml(message.slice(0, ALERT_ERROR_LIMIT));
  const reconnect = needsReconnect ? "Vào web bấm “Kết nối YouTube” lại.\n" : "";
  const link = `${WEB_URL}/videos/${videoId}`;
  const alert = `⚠️ <b>Tự đăng YouTube lỗi</b> video #${videoId}\n${reason}\n${reconnect}${escapeHtml(advice)} 👉 ${link}`;
  await notify(alert);
}

/**
 * Ghi trạng thái sau lượt đăng lỗi mà không mở đường đăng lại một video có thể đã nằm trên YouTube, rồi báo chủ kênh.
 * @param failure - video, tiến độ upload và lỗi
 * @returns cách đã chốt lượt đăng
 * @remarks Không ném vì DB: người gọi còn phải đóng tiến độ lượt đăng.
 */
export async function recordPublicationFailure(failure: PublicationFailure): Promise<PublicationSettlement> {
  const settlement = await settleFailedUpload(failure);
  if (!settlement.claimed) {
    await announceFailure({ ...failure, advice: settlement.advice });
  }

  return settlement;
}
