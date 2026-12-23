import { sql } from "drizzle-orm";
import { videos } from "@/db/schema";
import { YOUTUBE_UPLOAD_RECONCILE_PATTERN, YOUTUBE_UPLOAD_RECONCILE_PREFIX } from "./constants/youtube-upload.constant";

/**
 * Video đã lên YouTube nhưng chưa lưu được id: chủ kênh phải đối soát, mọi đường đăng phải bỏ qua.
 * @param uploadError - cột `upload_error` của video
 * @returns true khi đang chờ đối soát
 */
export const isAwaitingUploadReconcile = (uploadError: string | null | undefined) =>
  uploadError?.startsWith(YOUTUBE_UPLOAD_RECONCILE_PREFIX) ?? false;

/** Điều kiện SQL loại video đang chờ đối soát; vòng nhận lại hoặc dựng lại không được xoá dấu này. */
export const notAwaitingUploadReconcile = sql`coalesce(${videos.uploadError}, '') not like ${YOUTUBE_UPLOAD_RECONCILE_PATTERN}`;
