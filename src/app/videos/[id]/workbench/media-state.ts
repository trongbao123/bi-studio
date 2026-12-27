import { PROGRESS_COPY } from "./constants/render-progress.constant";

/** Phần của thẻ media mà việc phát cần. */
export interface Playable {
  /** Bắt đầu phát; bị từ chối khi nguồn hỏng hoặc bị đổi giữa chừng. */
  play: () => Promise<void>;
}

/** Tên lỗi trình duyệt trả khi người xem dừng hoặc đổi đoạn trước lúc kịp phát. */
const INTERRUPTED = "AbortError";

/**
 * Phát và báo kết quả thay vì để lời hứa bị từ chối trôi đi.
 *
 * @param media - Thẻ audio hoặc video.
 * @returns Sai khi media không phát được; người xem tự ngắt thì không tính là lỗi.
 */
export async function startPlayback(media: Playable): Promise<boolean> {
  try {
    await media.play();

    return true;
  } catch (error) {
    const isInterrupted = error instanceof DOMException && error.name === INTERRUPTED;
    if (isInterrupted) return true;

    console.warn("Không phát được media:", error);

    return false;
  }
}

/**
 * Chữ dưới một ảnh của lượt dựng.
 *
 * @param image - Ảnh đã vẽ chưa và có tải lỗi không.
 * @returns Chữ, null khi ảnh chưa vẽ.
 */
export function imageCaption({ isDrawn, isBroken }: { isDrawn: boolean; isBroken: boolean }): string | null {
  if (!isDrawn) return null;

  return isBroken ? PROGRESS_COPY.brokenImage : PROGRESS_COPY.drawnImage;
}
