import type { WebArtistAspect } from "./enums/WebArtistAspect.enum";
import { WebArtistItemStatus } from "./enums/WebArtistItemStatus.enum";

/** Một ảnh render cần mà chưa có. */
export interface WebImageRequest {
  /** Đường dẫn file ảnh (tuyệt đối ở pipeline, tương đối khi lưu hàng vẽ). */
  file: string;
  /** Prompt vẽ ảnh. */
  prompt: string;
  /** Chiều rộng ảnh cần. */
  width: number;
  /** Chiều cao ảnh cần. */
  height: number;
}

/** Một mục trong hàng vẽ của video (giá trị lưu ở `app_settings`). */
export interface WebArtistItem extends WebImageRequest {
  /** Video cần ảnh. */
  videoId: number;
  /** Thứ tự vẽ trong video. */
  order: number;
  /** Chưa vẽ hay đã lên release. */
  status: WebArtistItemStatus;
  /** Id asset trên release khi đã xong. */
  assetId?: number;
  /** Số lần extension báo lỗi cho mục này. */
  attempts: number;
  /** Lỗi gần nhất extension báo. */
  lastError?: string;
}

/** Việc vẽ studio giao cho extension. */
export interface WebArtistJob {
  /** Video cần ảnh. */
  videoId: number;
  /** Tên file ảnh cần tạo. */
  file: string;
  /** Prompt đầy đủ để dán vào ChatGPT. */
  prompt: string;
  /** Số ảnh của video đã xong. */
  done: number;
  /** Tổng số ảnh của video. */
  total: number;
  /** Chiều rộng ảnh cần. */
  width: number;
  /** Chiều cao ảnh cần. */
  height: number;
  /** Tỉ lệ khung khớp với câu chỉ thị khung trong prompt. */
  aspect: WebArtistAspect;
}

/** Kết quả một lần extension xin việc. */
export interface WebArtistClaim {
  /** Việc giao; null khi không có mục rảnh. */
  job: WebArtistJob | null;
  /** Số mục còn chờ vẽ nhưng đang bị giữ chỗ; 0 và không có job nghĩa là hết việc thật. */
  waiting: number;
  /** Gợi ý extension hỏi lại sau bấy nhiêu mili giây. */
  retryAfterMs: number;
}

/** Tiến độ vẽ ảnh của một video. */
export interface WebArtProgress {
  /** Số ảnh đã xong. */
  done: number;
  /** Tổng số ảnh trong hàng vẽ. */
  total: number;
}

/** Kế hoạch ghi hàng vẽ sau một lượt render. */
export interface WebRegistrationPlan {
  /** Mục cần ghi (mới hoặc đặt lại về pending). */
  upserts: WebArtistItem[];
  /** File của mục pending cũ không còn cần. */
  deletes: string[];
}

/** Đầu vào lập kế hoạch ghi hàng vẽ. */
export interface WebRegistrationInput {
  /** Video đang đăng ký. */
  videoId: number;
  /** Mục đã có trong hàng vẽ của video. */
  existing: WebArtistItem[];
  /** Ảnh còn thiếu lượt render này. */
  requests: WebImageRequest[];
}
