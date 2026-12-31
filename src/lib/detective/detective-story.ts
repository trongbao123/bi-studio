import type { Video } from "@/db/schema";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";

/** Khoá kênh YouTube của bộ trinh thám (Trinh Thám Nửa Đêm). */
export const DETECTIVE_CHANNEL_KEY = "trinh-tham";

/** Thể loại của bộ trinh thám. */
export const DETECTIVE_GENRE = "Trinh thám";

/** Câu báo khi một đường chung (web hoặc vòng tự động) đụng bộ trinh thám. */
export const DETECTIVE_PIPELINE_MESSAGE = "Kênh trinh thám dựng bằng bộ vẽ 2D riêng — luồng truyện chung không viết hay dựng lại cho kênh này.";

/** Lý do từ chối đường đăng không do chủ kênh duyệt. */
export const DETECTIVE_OWNER_ONLY_MESSAGE = "Video trinh thám chỉ đăng khi chủ kênh bấm duyệt.";

/** Câu báo khi chương đã duyệt mà máy dựng chưa nhận việc. */
export const DETECTIVE_DISPATCH_MESSAGE = "Đã duyệt nhưng chưa gọi được máy dựng. Bấm Bỏ duyệt rồi Duyệt lại để gọi lần nữa.";

/** Video đang dựng mà im quá số phút này thì coi như máy đã chết; dài hơn khoảng im lâu nhất là vẽ hình 45 phút rồi ghép 80 phút. */
export const DETECTIVE_STALE_MINUTES = 150;

const MINUTE_MS = 60_000;
const WAITING_STATUSES: readonly Video["status"][] = ["failed", "queued"];

/** Phần của video cần xét trước khi cho máy chạy tiếp. */
export type DetectiveRun = Pick<Video, "status" | "updatedAt" | "uploadStatus" | "youtubeVideoId">;

/**
 * Video hỏng, còn chờ, hoặc đang dựng mà im quá lâu thì được xếp lại; đã xong hay đang đăng thì để yên.
 * @param video - trạng thái hiện tại của video
 * @param now - giờ xét
 * @returns true nếu duyệt lại phải gọi máy dựng
 */
export function canResumeDetective({ status, updatedAt, uploadStatus, youtubeVideoId }: DetectiveRun, now = new Date()): boolean {
  if (youtubeVideoId || uploadStatus === "uploading") {
    return false;
  }

  const silentMinutes = (now.getTime() - updatedAt.getTime()) / MINUTE_MS;
  const isStuck = status === ChapterVideoStatus.Rendering && silentMinutes > DETECTIVE_STALE_MINUTES;

  return isStuck || WAITING_STATUSES.includes(status);
}

type DetectiveOwner =Partial<Record<"genre" | "channel", string | null>>;

/**
 * Bộ thuộc kênh trinh thám. Xét cả khoá kênh lẫn thể loại, như kênh bóng đá.
 * @param story - bộ truyện hoặc hàng đọc có thể loại/kênh
 * @returns true nếu phải để đường dựng 2D lo
 */
export const isDetectiveStory = (story: DetectiveOwner | null | undefined) =>
  story?.channel === DETECTIVE_CHANNEL_KEY || story?.genre === DETECTIVE_GENRE;
