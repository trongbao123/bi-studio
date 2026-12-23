import { sql } from "drizzle-orm";
import { videos } from "@/db/schema";
import {
  YOUTUBE_UPLOAD_IN_FLIGHT_PREFIX, YOUTUBE_UPLOAD_LEASE_MS, YOUTUBE_UPLOAD_RECONCILE_PATTERN, YOUTUBE_UPLOAD_RECONCILE_PREFIX,
} from "./constants/youtube-upload.constant";

/**
 * Video đã lên YouTube nhưng chưa lưu được id: chủ kênh phải đối soát, mọi đường đăng phải bỏ qua.
 * @param uploadError - cột `upload_error` của video
 * @returns true khi đang chờ đối soát
 */
export const isAwaitingUploadReconcile = (uploadError: string | null | undefined) =>
  uploadError?.startsWith(YOUTUBE_UPLOAD_RECONCILE_PREFIX) ?? false;

/** Điều kiện SQL loại video đang chờ đối soát; vòng nhận lại hoặc dựng lại không được xoá dấu này. */
export const notAwaitingUploadReconcile = sql`coalesce(${videos.uploadError}, '') not like ${YOUTUBE_UPLOAD_RECONCILE_PATTERN}`;

/**
 * Dấu của một lượt upload đang chạy.
 * @param now - giờ của nhịp này
 * @returns giá trị ghi vào `upload_error`
 */
export function uploadInFlightMarker(now: Date): string {
  const beatAt = now.toISOString();
  const marker = `${YOUTUBE_UPLOAD_IN_FLIGHT_PREFIX}${beatAt}`;

  return marker;
}

/**
 * Lượt upload ghi dấu này còn sống: nhịp của nó chưa quá hạn.
 * @param uploadError - cột `upload_error` của video
 * @returns true khi không được gỡ dấu
 */
export function isUploadStillRunning(uploadError: string | null | undefined): boolean {
  if (!uploadError?.startsWith(YOUTUBE_UPLOAD_IN_FLIGHT_PREFIX)) {
    return false;
  }

  const beatText = uploadError.slice(YOUTUBE_UPLOAD_IN_FLIGHT_PREFIX.length);
  const silentMs = Date.now() - Date.parse(beatText);

  return silentMs < YOUTUBE_UPLOAD_LEASE_MS;
}

/** Video và đích của một lệnh đối soát. */
export interface ReconcileTarget {
  /** Video đang chờ đối soát. */
  videoId: number;
  /** Id YouTube đã biết, `none`, hoặc chỗ trống để chủ kênh điền. */
  youtubeId: string;
}

/**
 * Lệnh đối soát chủ kênh chạy bằng workflow render.
 * @param target - video và đích
 * @returns giá trị `video_id` của workflow
 */
export function reconcileCommand({ videoId, youtubeId }: ReconcileTarget): string {
  const command = `reconcile:${videoId}:${youtubeId}`;

  return command;
}
