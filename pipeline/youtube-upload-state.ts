import { setTimeout as pause } from "node:timers/promises";
import { and, eq, isNull, like } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { videos } from "@/db/schema";
import {
  YOUTUBE_UPLOAD_HEARTBEAT_MS, YOUTUBE_UPLOAD_IN_FLIGHT_PATTERN, YOUTUBE_UPLOAD_RESERVED_STATUS, YOUTUBE_UPLOAD_WRITE_RETRY_DELAYS_MS,
} from "@/lib/constants/youtube-upload.constant";
import { notAwaitingUploadReconcile, uploadInFlightMarker } from "@/lib/youtube-reconcile";
import { YoutubeUploadClaimed } from "./youtube-upload-claimed";

/** Cột của một video cần ghi trong lượt đăng. */
export interface VideoWrite {
  /** Video đang đăng. */
  videoId: number;
  /** Cột cần ghi. */
  patch: PgUpdateSetSource<typeof videos>;
  /** Chỉ ghi khi chưa lượt nào giữ hàng; dùng cho lượt chưa giành được dấu. */
  onlyUnclaimed?: boolean;
}

/**
 * Hàng còn giữ chỗ mà chưa lượt nào gửi tệp: đang đăng, chưa có id, không mang dấu.
 * @param videoId - video đang đăng
 * @returns điều kiện SQL
 */
export function unclaimedUpload(videoId: number) {
  const condition = and(
    eq(videos.id, videoId), eq(videos.uploadStatus, YOUTUBE_UPLOAD_RESERVED_STATUS), isNull(videos.youtubeVideoId), notAwaitingUploadReconcile,
  );

  return condition;
}

async function applyWrite({ videoId, patch, onlyUnclaimed }: VideoWrite): Promise<boolean> {
  if (!onlyUnclaimed) {
    await db().update(videos).set(patch).where(eq(videos.id, videoId));

    return true;
  }

  const written = await db().update(videos).set(patch).where(unclaimedUpload(videoId)).returning({ id: videos.id });

  return written.length > 0;
}

/**
 * Ghi trạng thái đăng, thử lại có giãn cách khi DB từ chối.
 * @param write - video và cột cần ghi
 * @returns false khi `onlyUnclaimed` mà hàng đã thuộc lượt khác
 * @throws lỗi của lần thử cuối
 */
export async function writeUploadState(write: VideoWrite): Promise<boolean> {
  for (const delayMs of YOUTUBE_UPLOAD_WRITE_RETRY_DELAYS_MS) {
    try {
      return await applyWrite(write);
    } catch (error) {
      console.warn(`⚠ Video #${write.videoId}: ghi trạng thái đăng lỗi, thử lại — ${error instanceof Error ? error.message : error}`);
      await pause(delayMs);
    }
  }

  return applyWrite(write);
}

async function beat(videoId: number): Promise<void> {
  const stillInFlight = and(eq(videos.id, videoId), like(videos.uploadError, YOUTUBE_UPLOAD_IN_FLIGHT_PATTERN));
  try {
    await db().update(videos).set({ uploadError: uploadInFlightMarker(new Date()) }).where(stillInFlight);
  } catch (error) {
    console.warn(`⚠ Video #${videoId}: không làm mới được dấu đang tải — ${error instanceof Error ? error.message : error}`);
  }
}

async function claimUpload(videoId: number): Promise<void> {
  const marker = { uploadError: uploadInFlightMarker(new Date()) };
  const claimed = await db().update(videos).set(marker).where(unclaimedUpload(videoId)).returning({ id: videos.id });
  if (!claimed.length) {
    throw new YoutubeUploadClaimed(`Video #${videoId} đang được một lượt khác đăng — lượt này dừng, không gửi tệp.`);
  }
}

/**
 * Ghi dấu "đang tải" trước khi gửi tệp và làm mới nó tới khi được dừng.
 * @param videoId - video sắp gửi tệp
 * @returns hàm dừng nhịp, đợi nhịp đang ghi xong
 * @throws YoutubeUploadClaimed khi lượt khác đã giữ video; lỗi DB khi không ghi được dấu. Cả hai: không được gửi tệp
 */
export async function markUploadInFlight(videoId: number): Promise<() => Promise<void>> {
  await claimUpload(videoId);
  let pending = Promise.resolve();
  const timer = setInterval(() => {
    pending = pending.then(() => beat(videoId));
  }, YOUTUBE_UPLOAD_HEARTBEAT_MS);
  timer.unref();
  const stop = async () => {
    clearInterval(timer);
    await pending;
  };

  return stop;
}
