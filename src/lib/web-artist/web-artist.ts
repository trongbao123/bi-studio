import {
  BYTE_TEXT_ENCODING, JPEG_MAGIC, PNG_MAGIC, PNG_MAGIC_OFFSET, WEBP_MAGIC_OFFSET, SAFE_RENDER_FILE_PATTERN, WEBP_MAGIC, WEB_ARTIST_DISPATCH_PREFIX, WEB_ARTIST_ITEM_PREFIX,
  WEB_ARTIST_LEASE_PREFIX, WEB_ARTIST_PENDING_MESSAGE, WEB_IMAGE_MIN_BYTES, WEB_PROMPT_LANDSCAPE, WEB_PROMPT_PORTRAIT, WEB_PROMPT_SQUARE,
} from "./constants/web-artist.constant";
import { WebArtistAspect } from "./enums/WebArtistAspect.enum";
import { WebArtistItemStatus } from "./enums/WebArtistItemStatus.enum";
import type { WebArtProgress, WebArtistClaim, WebArtistItem, WebArtistJob, WebImageRequest, WebRegistrationInput, WebRegistrationPlan } from "./web-artist.types";

export type { WebArtProgress, WebArtistClaim, WebArtistItem, WebArtistJob, WebImageRequest, WebRegistrationInput, WebRegistrationPlan };

/** Ném khi ảnh cần vẽ trên trình duyệt: render dừng êm, chờ extension. Không phải hết lượt nên không kế thừa QuotaExhaustedError. */
export class WebArtistPendingError extends Error {
  /** Ảnh còn thiếu, cần extension vẽ. */
  readonly requests: WebImageRequest[];

  /**
   * @param requests - ảnh còn thiếu
   */
  constructor(requests: WebImageRequest[]) {
    super(`${WEB_ARTIST_PENDING_MESSAGE}: ${requests.length} ảnh`);
    this.name = "WebArtistPendingError";
    this.requests = requests;
  }
}

/**
 * Byte tại vị trí cho trước có đọc ra đúng chuỗi chữ ký không.
 * @param bytes - nội dung file
 * @param offset - vị trí bắt đầu chữ ký
 * @param text - chữ ký cần khớp
 * @returns true nếu khớp
 */
function hasTextAt(bytes: Buffer, offset: number, text: string): boolean {
  const slice = bytes.subarray(offset, offset + text.length);

  return slice.toString(BYTE_TEXT_ENCODING) === text;
}

/**
 * Ảnh JPEG/PNG/WebP lớn hơn ngưỡng tối thiểu — chặn file lỗi/HTML bị lưu nhầm.
 * @param bytes - nội dung file
 * @returns true nếu hợp lệ
 */
export function isValidImageBytes(bytes: Buffer): boolean {
  if (bytes.length <= WEB_IMAGE_MIN_BYTES) {
    return false;
  }

  const isJpeg = bytes[0] === JPEG_MAGIC[0] && bytes[1] === JPEG_MAGIC[1];
  const isPng = hasTextAt(bytes, PNG_MAGIC_OFFSET, PNG_MAGIC);
  const isWebp = hasTextAt(bytes, WEBP_MAGIC_OFFSET, WEBP_MAGIC);

  return isJpeg || isPng || isWebp;
}

/**
 * Đường dẫn ảnh render có an toàn để làm tên asset không: tương đối, ký tự đơn giản, đuôi .jpg, không `..`.
 * @param file - đường dẫn cần kiểm
 * @returns true nếu an toàn
 */
export function isSafeRenderFile(file: string): boolean {
  const matchesPattern = SAFE_RENDER_FILE_PATTERN.test(file);
  const isAbsolute = file.startsWith("/");
  const escapesDir = file.split("/").includes("..");

  return matchesPattern && !isAbsolute && !escapesDir;
}

/** Câu chỉ thị khung hình theo tỉ lệ khung. */
const ORIENTATION_INSTRUCTION: Record<WebArtistAspect, string> = {
  [WebArtistAspect.Landscape]: WEB_PROMPT_LANDSCAPE,
  [WebArtistAspect.Portrait]: WEB_PROMPT_PORTRAIT,
  [WebArtistAspect.Square]: WEB_PROMPT_SQUARE,
};

/**
 * Tỉ lệ khung của ảnh cần vẽ: nguồn duy nhất cho câu chỉ thị khung trong prompt và cho extension.
 * @param request - ảnh cần vẽ
 * @returns ngang, dọc hoặc vuông
 */
export function aspectOf(request: Pick<WebImageRequest, "width" | "height">): WebArtistAspect {
  if (request.width > request.height) {
    return WebArtistAspect.Landscape;
  }

  if (request.width < request.height) {
    return WebArtistAspect.Portrait;
  }

  return WebArtistAspect.Square;
}

/**
 * Prompt dán vào ChatGPT: prompt ảnh + chỉ thị khung hình, không chữ, không hỏi lại.
 * @param request - ảnh cần vẽ
 * @returns prompt đầy đủ
 */
export function chatPromptFor(request: WebImageRequest): string {
  const orientation = ORIENTATION_INSTRUCTION[aspectOf(request)];

  return `${request.prompt}\n\n${orientation}`;
}

/**
 * Lập kế hoạch ghi hàng vẽ: mọi ảnh thiếu thành mục pending theo thứ tự; mục pending cũ không còn thiếu bị xoá;
 * mục done không được liệt kê lại giữ nguyên.
 * @param registration - video, mục hiện có, ảnh còn thiếu
 * @returns mục cần ghi và file cần xoá
 */
export function planWebRegistration(registration: WebRegistrationInput): WebRegistrationPlan {
  const { videoId, existing, requests } = registration;
  const requestedList = requests.map((request) => request.file);
  const requestedFiles = new Set(requestedList);
  const upserts = requests.map((request, order) => ({ ...request, videoId, order, status: WebArtistItemStatus.Pending, attempts: 0 }));
  const stalePending = existing.filter((item) => item.status === WebArtistItemStatus.Pending && !requestedFiles.has(item.file));
  const deletes = stalePending.map((item) => item.file);

  return { upserts, deletes };
}

/**
 * Tiến độ vẽ của một video.
 * @param items - mục trong hàng vẽ
 * @returns số đã xong trên tổng
 */
export function summarizeWebArt(items: WebArtistItem[]): WebArtProgress {
  const done = items.filter((item) => item.status === WebArtistItemStatus.Done).length;

  return { done, total: items.length };
}

/**
 * Khoá `app_settings` của một mục vẽ.
 * @param videoId - video
 * @param file - file ảnh tương đối
 * @returns khoá
 */
export function webArtistItemKey(videoId: number, file: string): string {
  return `${WEB_ARTIST_ITEM_PREFIX}${videoId}:${file}`;
}

/**
 * Khoá `app_settings` của lease một mục vẽ.
 * @param videoId - video
 * @param file - file ảnh tương đối
 * @returns khoá
 */
export function webArtistLeaseKey(videoId: number, file: string): string {
  return `${WEB_ARTIST_LEASE_PREFIX}${videoId}:${file}`;
}

/**
 * Khoá `app_settings` chặn dispatch render hai lần cho một video.
 * @param videoId - video
 * @returns khoá
 */
export function webArtistDispatchKey(videoId: number): string {
  return `${WEB_ARTIST_DISPATCH_PREFIX}${videoId}`;
}

/**
 * Gom mục theo video.
 * @param items - mục của nhiều video
 * @returns mục của từng video
 */
export function groupItemsByVideo(items: WebArtistItem[]): Map<number, WebArtistItem[]> {
  const groups = new Map<number, WebArtistItem[]>();

  for (const item of items) {
    const group = groups.get(item.videoId) ?? [];
    group.push(item);
    groups.set(item.videoId, group);
  }

  return groups;
}
