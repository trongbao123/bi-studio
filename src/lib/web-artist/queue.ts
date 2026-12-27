import path from "node:path";
import { WEB_ARTIST_MESSAGE_MAX, WEB_ARTIST_RETRY_AFTER_MS, WEB_IMAGE_MAX_BYTES } from "./constants/web-artist.constant";
import { WebArtistItemStatus } from "./enums/WebArtistItemStatus.enum";
import { dispatchStudioRender } from "./dispatch-render";
import { databaseWebArtistStore } from "./queue-store";
import { isWebArtistPrimary } from "./routing";
import type {
  CompleteWebImageInput, CompleteWebImageResult, WebArtistEventInput, WebArtistQueueDeps, WebArtistQueueState,
} from "./queue.types";
import { uploadWebImage } from "./release-upload";
import { WebArtistInputError } from "./web-artist-input-error";
import {
  aspectOf, chatPromptFor, groupItemsByVideo, isSafeRenderFile, isValidImageBytes, planWebRegistration, summarizeWebArt, type WebArtProgress, type WebArtistClaim,
  type WebArtistItem, type WebImageRequest,
} from "./web-artist";

export { WebArtistInputError };

/** HTTP 400: tham số sai. */
const STATUS_BAD_REQUEST = 400;
/** HTTP 404: không có mục. */
const STATUS_NOT_FOUND = 404;
/** HTTP 409: mục đã xong. */
const STATUS_CONFLICT = 409;
/** HTTP 413: ảnh quá lớn. */
const STATUS_TOO_LARGE = 413;
/** HTTP 415: không phải ảnh hợp lệ. */
const STATUS_UNSUPPORTED = 415;
/** HTTP 502: GitHub lỗi. */
const STATUS_BAD_GATEWAY = 502;

/** Phụ thuộc thật: DB, GitHub, đồng hồ hệ thống. */
export const defaultWebArtistDeps: WebArtistQueueDeps = {
  store: databaseWebArtistStore,
  upload: uploadWebImage,
  dispatch: dispatchStudioRender,
  now: () => new Date(),
};

/**
 * Ghi hàng vẽ của video theo ảnh còn thiếu: mục thiếu thành pending, mục pending cũ không còn thiếu bị xoá, khoá dispatch được xoá.
 * @param videoId - video
 * @param requests - ảnh còn thiếu
 * @param deps - phụ thuộc
 */
export async function registerWebImages(videoId: number, requests: WebImageRequest[], deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<void> {
  const existing = await deps.store.listItems([videoId]);
  const plan = planWebRegistration({ videoId, existing, requests });

  await deps.store.upsertItems(plan.upserts);
  await deps.store.deleteItems(videoId, plan.deletes);
  await deps.store.releaseDispatchLock(videoId);
}

/**
 * Mục pending xếp theo video rồi theo thứ tự vẽ.
 * @param items - mọi mục
 * @returns mục pending đã xếp
 */
function sortedPending(items: WebArtistItem[]): WebArtistItem[] {
  const pending = items.filter((item) => item.status === WebArtistItemStatus.Pending);

  return pending.sort((first, second) => first.videoId - second.videoId || first.order - second.order);
}

/**
 * Giao mục vẽ kế tiếp cho extension và giữ lease. Không có mục rảnh thì báo còn bao nhiêu mục đang bị giữ chỗ,
 * để extension phân biệt "hết việc thật" (waiting 0) với "chờ rồi hỏi lại".
 * @param deps - phụ thuộc
 * @returns việc vẽ kèm số mục đang chờ và gợi ý hỏi lại
 */
export async function claimNextWebImage(deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<WebArtistClaim> {
  const items = await deps.store.listItems();
  const itemsByVideo = groupItemsByVideo(items);
  const now = deps.now();
  const pending = sortedPending(items);

  for (const candidate of pending) {
    const claimed = await deps.store.tryClaimLease(candidate.videoId, candidate.file, now);
    if (claimed) {
      const progress = summarizeWebArt(itemsByVideo.get(candidate.videoId) ?? []);
      const prompt = chatPromptFor(candidate);
      const { videoId, file, width, height } = candidate;
      const job = { videoId, file, prompt, done: progress.done, total: progress.total, width, height, aspect: aspectOf(candidate) };

      return { job, waiting: 0, retryAfterMs: WEB_ARTIST_RETRY_AFTER_MS };
    }
  }

  return { job: null, waiting: pending.length, retryAfterMs: WEB_ARTIST_RETRY_AFTER_MS };
}

/**
 * Kích hoạt render một lần cho video: giành khoá trước, lỗi hoặc chưa cấu hình GitHub thì nhả khoá để thử lại.
 * @param videoId - video đã đủ ảnh
 * @param deps - phụ thuộc
 * @returns true nếu đã dispatch
 */
async function dispatchOnce(videoId: number, deps: WebArtistQueueDeps): Promise<boolean> {
  const hasLock = await deps.store.claimDispatchLock(videoId);
  if (!hasLock) {
    return false;
  }

  try {
    const dispatched = await deps.dispatch(videoId);
    if (!dispatched) {
      await deps.store.releaseDispatchLock(videoId);
    }

    return dispatched;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`⚠ Dispatch render video #${videoId} lỗi, sẽ thử lại: ${reason}`);
    await deps.store.releaseDispatchLock(videoId);

    return false;
  }
}

/**
 * Dispatch render cho mọi video đủ ảnh mà chưa có khoá dispatch.
 * @param deps - phụ thuộc
 */
export async function dispatchReadyWebArt(deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<void> {
  const items = await deps.store.listItems();
  const itemsByVideo = groupItemsByVideo(items);

  for (const [videoId, videoItems] of itemsByVideo) {
    const progress = summarizeWebArt(videoItems);
    if (progress.done === progress.total) {
      await dispatchOnce(videoId, deps);
    }
  }
}

/**
 * Kiểm ảnh extension gửi: file an toàn, đủ nhỏ, đúng định dạng.
 * @param upload - ảnh gửi lên
 * @throws WebArtistInputError mã 400/413/415
 */
function validateUploadedImage(upload: CompleteWebImageInput): void {
  if (!isSafeRenderFile(upload.file)) {
    throw new WebArtistInputError(STATUS_BAD_REQUEST, "Tên file ảnh không an toàn.");
  }

  if (upload.bytes.length > WEB_IMAGE_MAX_BYTES) {
    throw new WebArtistInputError(STATUS_TOO_LARGE, "Ảnh lớn hơn 4 MB.");
  }

  if (!isValidImageBytes(upload.bytes)) {
    throw new WebArtistInputError(STATUS_UNSUPPORTED, "Không phải ảnh JPEG/PNG/WebP hợp lệ (cần lớn hơn 10 KB).");
  }
}

/**
 * Nhận ảnh cho một mục: kiểm, đẩy lên release `video-<id>` đúng tên file, đánh dấu xong; mục cuối thì dispatch render một lần.
 * @param upload - ảnh gửi lên
 * @param deps - phụ thuộc
 * @returns tiến độ và đã dispatch hay chưa
 * @throws WebArtistInputError mã 400/404/409/413/415/502
 */
export async function completeWebImage(upload: CompleteWebImageInput, deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<CompleteWebImageResult> {
  validateUploadedImage(upload);
  const { videoId, file, bytes, contentType } = upload;
  const registered = await deps.store.findImageItem(videoId, file);
  if (!registered) {
    throw new WebArtistInputError(STATUS_NOT_FOUND, "Không có mục vẽ này.");
  }

  if (registered.status === WebArtistItemStatus.Done) {
    throw new WebArtistInputError(STATUS_CONFLICT, "Mục này đã có ảnh.");
  }

  const assetId = await deps.upload({ videoId, name: path.basename(file), bytes, contentType }).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);

    throw new WebArtistInputError(STATUS_BAD_GATEWAY, `GitHub lỗi: ${reason}`);
  });
  const marked = await deps.store.markDone(videoId, file, assetId);
  if (!marked) {
    throw new WebArtistInputError(STATUS_CONFLICT, "Mục này đã có ảnh.");
  }

  const progress = summarizeWebArt(await deps.store.listItems([videoId]));
  const isLast = progress.done === progress.total;
  const dispatched = isLast ? await dispatchOnce(videoId, deps) : false;

  return { done: progress.done, total: progress.total, dispatched };
}

/**
 * Ghi lỗi/hết hạn mức của một mục: tăng số lần lỗi, lưu thông điệp, cho mục nghỉ một kỳ lease. Mục không có hoặc đã xong thì bỏ qua (cập nhật có điều kiện trong DB).
 * @param event - sự kiện
 * @param deps - phụ thuộc
 */
export async function recordWebImageEvent(event: WebArtistEventInput, deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<void> {
  const lastError = event.message.slice(0, WEB_ARTIST_MESSAGE_MAX);
  const isRecorded = await deps.store.recordFailure(event.videoId, event.file, lastError);
  if (!isRecorded) {
    return;
  }

  await deps.store.refreshLease(event.videoId, event.file, deps.now());
}

/**
 * Tiến độ vẽ của nhiều video.
 * @param videoIds - video cần xem
 * @param deps - phụ thuộc
 * @returns tiến độ theo video; video không có hàng vẽ thì không có mặt
 */
export async function webArtProgress(videoIds: number[], deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<Map<number, WebArtProgress>> {
  const items = await deps.store.listItems(videoIds);
  const progress = new Map<number, WebArtProgress>();

  for (const [videoId, videoItems] of groupItemsByVideo(items)) {
    progress.set(videoId, summarizeWebArt(videoItems));
  }

  return progress;
}

/**
 * Tiến độ vẽ để hiện trên UI: chỉ khi web còn đứng đầu cài đặt AI vẽ (đổi sang AI khác thì máy dựng lại bằng AI đó, không còn chờ extension).
 * @param videoIds - video cần xem
 * @param deps - phụ thuộc
 * @returns tiến độ theo video; rỗng khi web không đứng đầu
 */
export async function webArtProgressForDisplay(videoIds: number[], deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<Map<number, WebArtProgress>> {
  const isPrimary = await isWebArtistPrimary();
  if (!isPrimary) {
    return new Map();
  }

  return webArtProgress(videoIds, deps);
}

/**
 * Mọi mục vẽ của video cho màn tiến độ; chỉ đọc khi web còn đứng đầu cài đặt AI vẽ.
 *
 * @param query - video và phụ thuộc
 * @returns mục theo thứ tự vẽ; rỗng khi web không đứng đầu
 */
export async function listWebImages({ videoId, deps = defaultWebArtistDeps }: { videoId: number; deps?: WebArtistQueueDeps }): Promise<WebArtistItem[]> {
  const isPrimary = await isWebArtistPrimary();
  if (!isPrimary) {
    return [];
  }

  const items = await deps.store.listItems([videoId]);

  return [...items].sort((a, b) => a.order - b.order);
}

/**
 * Số mục còn chờ và tổng của một video.
 * @param videoId - video
 * @param deps - phụ thuộc
 * @returns pending và tổng
 */
export async function webArtistQueueState(videoId: number, deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<WebArtistQueueState> {
  const items = await deps.store.listItems([videoId]);
  const pending = items.filter((item) => item.status === WebArtistItemStatus.Pending).length;

  return { pending, total: items.length };
}

/**
 * Mục đã có ảnh trên release của video.
 * @param videoId - video
 * @param deps - phụ thuộc
 * @returns mục done kèm assetId
 */
export async function listDoneWebImages(videoId: number, deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<WebArtistItem[]> {
  const items = await deps.store.listItems([videoId]);

  return items.filter((item) => item.status === WebArtistItemStatus.Done && item.assetId !== undefined);
}

/**
 * Xoá hàng vẽ của video (sau khi render xong).
 * @param videoId - video
 * @param deps - phụ thuộc
 */
export async function clearWebArtistQueue(videoId: number, deps: WebArtistQueueDeps = defaultWebArtistDeps): Promise<void> {
  await deps.store.deleteVideo(videoId);
}
