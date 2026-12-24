import { touchBrowserSeen } from "@/lib/browser-presence";
import { WEB_IMAGE_CONTENT_TYPES, WEB_IMAGE_MAX_BYTES } from "@/lib/web-artist/constants/web-artist.constant";
import { completeWebImage } from "@/lib/web-artist/queue";
import { WebArtistInputError } from "@/lib/web-artist/web-artist-input-error";
import { isSafeRenderFile } from "@/lib/web-artist/web-artist";

/** Thông điệp khi ảnh vượt giới hạn. */
const TOO_LARGE_MESSAGE = "Ảnh lớn hơn 4 MB.";

/** HTTP 400: tham số sai. */
const STATUS_BAD_REQUEST = 400;
/** HTTP 413: ảnh quá lớn. */
const STATUS_TOO_LARGE = 413;
/** HTTP 415: không phải ảnh. */
const STATUS_UNSUPPORTED = 415;
/** HTTP 500: lỗi máy chủ. */
const STATUS_SERVER_ERROR = 500;

/**
 * Trả lỗi JSON với mã HTTP.
 * @param status - mã HTTP
 * @param message - thông điệp
 * @returns phản hồi lỗi
 */
function errorResponse(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

/**
 * Nhận ảnh extension vẽ xong cho một mục: kiểm tham số, kích thước, rồi giao hàng vẽ đẩy lên release.
 * @param request - body là bytes ảnh; query `videoId` và `file`
 * @returns `{ ok, done, total, dispatched }` hoặc lỗi 400/404/409/413/415/500/502
 */
export async function POST(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const videoId = Number(searchParams.get("videoId"));
  const file = searchParams.get("file") ?? "";
  const hasValidVideoId = Number.isInteger(videoId) && videoId >= 1;
  if (!hasValidVideoId || !isSafeRenderFile(file)) {
    return errorResponse(STATUS_BAD_REQUEST, "Thiếu hoặc sai videoId/file.");
  }

  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!WEB_IMAGE_CONTENT_TYPES.includes(contentType)) {
    return errorResponse(STATUS_UNSUPPORTED, "Chỉ nhận ảnh JPEG/PNG/WebP.");
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > WEB_IMAGE_MAX_BYTES) {
    return errorResponse(STATUS_TOO_LARGE, TOO_LARGE_MESSAGE);
  }

  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > WEB_IMAGE_MAX_BYTES) {
    return errorResponse(STATUS_TOO_LARGE, TOO_LARGE_MESSAGE);
  }

  try {
    await touchBrowserSeen(new Date());
    const result = await completeWebImage({ videoId, file, bytes, contentType });

    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof WebArtistInputError) {
      return errorResponse(error.status, error.message);
    }

    const reason = error instanceof Error ? error.message : String(error);

    return errorResponse(STATUS_SERVER_ERROR, reason);
  }
}
