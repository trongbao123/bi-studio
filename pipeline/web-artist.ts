import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videos, type Video } from "@/db/schema";
import { WEB_URL, notify } from "@/lib/notify";
import { WEB_ARTIST_PENDING_MESSAGE, WEB_ARTIST_QUEUED_STATUS, WEB_ARTIST_USER_HINT } from "@/lib/web-artist/constants/web-artist.constant";
import { isWebArtistPrimary } from "@/lib/web-artist/routing";
import { clearWebArtistQueue, listDoneWebImages, registerWebImages } from "@/lib/web-artist/queue";
import { WebArtistPendingError, isValidImageBytes, type WebImageRequest } from "@/lib/web-artist/web-artist";
import type { Tracker } from "./progress";
import { downloadReleaseAsset } from "./release";

/** Trạng thái video lỗi thật, không còn chờ vẽ. */
const WEB_ARTIST_FAILED_STATUS = "failed";

/** Dấu phân cách đường dẫn trong tên file lưu ở hàng vẽ. */
const POSIX_SEPARATOR = "/";

/** Dấu phân cách đường dẫn của hệ điều hành đang chạy. */
const NATIVE_SEPARATOR = path.sep;

/** Mã lỗi hệ điều hành khi file không tồn tại. */
const MISSING_FILE_CODE = "ENOENT";

/** Tiền tố đường dẫn đi ra ngoài thư mục gốc. */
const PARENT_SEGMENT = "..";

/**
 * Chế độ vẽ web: cùng predicate với hàng đợi, UI và /next để runner không ghi hàng vẽ mà phía Vercel ẩn.
 * @returns true nếu route đầu tiên trong cài đặt là web
 */
export async function webArtistPrimary(): Promise<boolean> {
  const isPrimary = await isWebArtistPrimary();

  return isPrimary;
}

/**
 * File có phải ảnh hợp lệ trên đĩa không.
 * @param file - đường dẫn file
 * @returns true nếu hợp lệ
 */
async function hasValidImage(file: string): Promise<boolean> {
  try {
    const bytes = await readFile(file);

    return isValidImageBytes(bytes);
  } catch (error) {
    const isMissing = (error as NodeJS.ErrnoException).code === MISSING_FILE_CODE;
    if (!isMissing) {
      console.warn(`⚠ Không đọc được ${file}: ${error instanceof Error ? error.message : String(error)}`);
    }

    return false;
  }
}

/**
 * Chặn render nếu còn ảnh chưa có: gom MỌI ảnh thiếu rồi ném một sentinel để vẽ một lượt, thay vì dừng ở ảnh đầu tiên.
 * @param requests - mọi ảnh render cần
 * @throws WebArtistPendingError khi còn ảnh thiếu
 */
export async function holdForWebArtist(requests: WebImageRequest[]): Promise<void> {
  const missing = await findMissingWebImages(requests);
  if (missing.length > 0) {
    throw new WebArtistPendingError(missing);
  }
}

/**
 * Những ảnh trong danh sách chưa có file hợp lệ trên đĩa.
 * @param requests - ảnh cần có
 * @returns ảnh còn thiếu
 */
export async function findMissingWebImages(requests: WebImageRequest[]): Promise<WebImageRequest[]> {
  const files = requests.map((request) => request.file);
  const pendingChecks = files.map(hasValidImage);
  const checks = await Promise.all(pendingChecks);

  return requests.filter((_, index) => !checks[index]);
}

/**
 * Chạy bước chuẩn bị ảnh; nếu bước đó dừng vì chờ extension vẽ thì gộp thêm các ảnh nền còn thiếu của lượt này
 * để một lượt đăng ký đủ, thay vì mỗi nhóm ảnh tốn một vòng chờ.
 * @param prepare - bước chuẩn bị ảnh có thể ném sentinel
 * @param loadBackdrops - ảnh nền cần vẽ thêm trong cùng lượt
 * @returns kết quả bước chuẩn bị
 * @throws WebArtistPendingError gộp ảnh thiếu của bước chuẩn bị và ảnh nền
 */
export async function prepareOrGatherWebImages<T>(prepare: () => Promise<T>, loadBackdrops: () => Promise<WebImageRequest[]>): Promise<T> {
  try {
    return await prepare();
  } catch (error) {
    if (!(error instanceof WebArtistPendingError)) {
      throw error;
    }

    const backdrops = await loadBackdrops();
    const missingBackdrops = await findMissingWebImages(backdrops);

    throw new WebArtistPendingError([...error.requests, ...missingBackdrops]);
  }
}

/**
 * Đường dẫn tương đối kiểu POSIX của file so với dir; null nếu file nằm ngoài dir.
 * @param dir - thư mục render
 * @param file - đường dẫn tuyệt đối
 * @returns đường dẫn tương đối hoặc null
 */
function relativeInside(dir: string, file: string): string | null {
  const relative = path.relative(dir, file);
  const escapes = relative === "" || relative.startsWith(PARENT_SEGMENT) || path.isAbsolute(relative);
  if (escapes) {
    return null;
  }

  const segments = relative.split(NATIVE_SEPARATOR);

  return segments.join(POSIX_SEPARATOR);
}

/**
 * Ghi ảnh còn thiếu của sentinel vào hàng vẽ của video (đường dẫn tương đối với dir; file ngoài dir bị loại).
 * @param videoId - video
 * @param dir - thư mục render
 * @param pending - sentinel mang danh sách ảnh thiếu
 * @returns số mục đã đăng ký
 */
export async function saveWebArtistRequests(videoId: number, dir: string, pending: WebArtistPendingError): Promise<number> {
  const saved: WebImageRequest[] = [];

  for (const request of pending.requests) {
    const relative = relativeInside(dir, request.file);
    if (relative) {
      saved.push({ ...request, file: relative });
    }
  }

  await registerWebImages(videoId, saved);

  return saved.length;
}

/**
 * Tải về những ảnh extension đã đẩy lên release mà thư mục render chưa có (kể cả ảnh nền thumbnail, tên không theo mẫu `long-img-*`).
 * Tải lỗi một ảnh thì bỏ qua: ảnh đó được đăng ký vẽ lại ở bước kiểm kế tiếp.
 * @param videoId - video
 * @param dir - thư mục render
 * @returns số ảnh đã tải
 */
export async function restoreWebArtistImages(videoId: number, dir: string): Promise<number> {
  const doneItems = await listDoneWebImages(videoId);
  let restored = 0;

  for (const item of doneItems) {
    const target = path.join(dir, item.file);
    const alreadyLocal = await hasValidImage(target);
    if (!alreadyLocal) {
      try {
        await mkdir(path.dirname(target), { recursive: true });
        await downloadReleaseAsset(item.assetId!, target);
        restored += 1;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`⚠ Không tải được ảnh ${item.file} từ release: ${reason}`);
      }
    }
  }

  return restored;
}

/** Dữ liệu để đưa video về hàng đợi chờ extension vẽ. */
export interface WebArtistDeferral {
  /** Video đang dựng. */
  videoId: number;
  /** Thư mục render của video. */
  dir: string;
  /** Sentinel mang danh sách ảnh thiếu. */
  pending: WebArtistPendingError;
  /** Số chương, để báo cho chủ kênh. */
  chapterNumber: number;
  /** Link lượt chạy hiện tại. */
  runUrl: string | null;
  /** Bộ ghi tiến độ của lượt dựng. */
  track: Pick<Tracker, "pause">;
}

/**
 * Đưa video về hàng đợi chờ vẽ ảnh: ghi hàng vẽ, giữ `queued` với thông điệp chờ (không phải lỗi), báo chủ kênh.
 * @param deferral - video, thư mục, ảnh thiếu, bộ ghi tiến độ
 */
export async function deferForWebArtist(deferral: WebArtistDeferral): Promise<void> {
  const { videoId, dir, pending, chapterNumber, runUrl, track } = deferral;
  const registered = await saveWebArtistRequests(videoId, dir, pending);
  const message = `${WEB_ARTIST_PENDING_MESSAGE}: ${registered} ảnh. ${WEB_ARTIST_USER_HINT}`;

  console.log(`🎨 ${WEB_ARTIST_PENDING_MESSAGE}: ${registered} ảnh — video #${videoId} giữ hàng đợi, extension vẽ xong sẽ tự dựng tiếp.`);
  await track.pause(message);
  await db().update(videos).set({ status: WEB_ARTIST_QUEUED_STATUS, error: message, updatedAt: new Date() }).where(eq(videos.id, videoId));
  await notify(`🎨 <b>Video #${videoId} chờ vẽ ${registered} ảnh trên trình duyệt</b> — chương ${chapterNumber}\n${runUrl ?? ""}\n👉 ${WEB_URL}/videos/${videoId}`);
}

/**
 * Dọn hàng vẽ khi lượt render kết thúc ở trạng thái failed: không để các dòng `web_artist:*` và khoá dispatch nằm mãi.
 * Video quay lại hàng đợi (hết lượt, chờ lượt sau) giữ nguyên để không vẽ lại ảnh đã có.
 * @param videoId - video vừa kết thúc lượt render
 * @param status - trạng thái video sau lượt render
 */
export async function releaseWebArtistQueueAfterRender(videoId: number, status: Video["status"]): Promise<void> {
  if (status === WEB_ARTIST_FAILED_STATUS) {
    await clearWebArtistQueue(videoId);
  }
}
