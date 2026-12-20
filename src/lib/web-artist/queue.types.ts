import type { WebArtistEventKind } from "./enums/WebArtistEventKind.enum";
import type { WebArtistItem } from "./web-artist.types";

/** Kho hàng vẽ — tách khỏi DB để logic hàng vẽ test được không cần cơ sở dữ liệu. */
export interface WebArtistStore {
  /**
   * Mục trong hàng vẽ.
   * @param videoIds - chỉ lấy các video này; bỏ trống thì lấy hết
   */
  listItems(videoIds?: number[]): Promise<WebArtistItem[]>;
  /**
   * Một mục theo video và file.
   * @param videoId - video
   * @param file - file ảnh tương đối
   */
  findImageItem(videoId: number, file: string): Promise<WebArtistItem | null>;
  /**
   * Ghi (thêm hoặc thay) các mục.
   * @param items - mục cần ghi
   */
  upsertItems(items: WebArtistItem[]): Promise<void>;
  /**
   * Xoá mục và lease của chúng.
   * @param videoId - video
   * @param files - file ảnh tương đối
   */
  deleteItems(videoId: number, files: string[]): Promise<void>;
  /**
   * Đánh dấu xong nguyên tử (chỉ khi còn pending) và xoá lease.
   * @param videoId - video
   * @param file - file ảnh tương đối
   * @param assetId - id asset trên release
   * @returns false nếu mục không còn pending
   */
  markDone(videoId: number, file: string, assetId: number): Promise<boolean>;
  /**
   * Ghi nhận một lỗi extension báo nguyên tử: tăng attempts và lưu lastError, chỉ khi mục còn pending.
   * @param videoId - video
   * @param file - file ảnh tương đối
   * @param lastError - thông điệp lỗi
   * @returns false nếu mục không còn pending (đã xong hoặc đã bị xoá)
   */
  recordFailure(videoId: number, file: string, lastError: string): Promise<boolean>;
  /**
   * Giữ lease nếu chưa ai giữ hoặc lease cũ đã quá hạn; ghi nguyên tử.
   * @param videoId - video
   * @param file - file ảnh tương đối
   * @param now - bây giờ
   * @returns true nếu giữ được
   */
  tryClaimLease(videoId: number, file: string, now: Date): Promise<boolean>;
  /**
   * Làm mới lease: mục nghỉ thêm một kỳ lease.
   * @param videoId - video
   * @param file - file ảnh tương đối
   * @param now - bây giờ
   */
  refreshLease(videoId: number, file: string, now: Date): Promise<void>;
  /**
   * Giành khoá dispatch của video (chỉ lần đầu thành công).
   * @param videoId - video
   * @returns true nếu giành được
   */
  claimDispatchLock(videoId: number): Promise<boolean>;
  /**
   * Nhả khoá dispatch.
   * @param videoId - video
   */
  releaseDispatchLock(videoId: number): Promise<void>;
  /**
   * Xoá mọi mục, lease và khoá dispatch của video.
   * @param videoId - video
   */
  deleteVideo(videoId: number): Promise<void>;
}

/** Đầu vào upload ảnh lên release. */
export interface WebImageUpload {
  /** Video sở hữu release. */
  videoId: number;
  /** Tên asset trên release. */
  name: string;
  /** Nội dung ảnh. */
  bytes: Buffer;
  /** Kiểu nội dung ảnh. */
  contentType: string;
}

/** Phụ thuộc của hàng vẽ; mặc định nối DB và GitHub thật. */
export interface WebArtistQueueDeps {
  /** Kho hàng vẽ. */
  store: WebArtistStore;
  /** Đẩy ảnh lên release, trả id asset. */
  upload: (upload: WebImageUpload) => Promise<number>;
  /** Kích hoạt render.yml; false nếu chưa cấu hình GitHub. */
  dispatch: (videoId: number) => Promise<boolean>;
  /** Đồng hồ. */
  now: () => Date;
}

/** Ảnh extension gửi lên cho một mục. */
export interface CompleteWebImageInput {
  /** Video cần ảnh. */
  videoId: number;
  /** File ảnh tương đối của mục. */
  file: string;
  /** Nội dung ảnh. */
  bytes: Buffer;
  /** Kiểu nội dung khai báo. */
  contentType: string;
}

/** Kết quả sau khi nhận ảnh. */
export interface CompleteWebImageResult {
  /** Số ảnh đã xong của video. */
  done: number;
  /** Tổng số ảnh của video. */
  total: number;
  /** Đã kích hoạt render trong lượt này. */
  dispatched: boolean;
}

/** Sự kiện extension báo về. */
export interface WebArtistEventInput {
  /** Video cần ảnh. */
  videoId: number;
  /** File ảnh tương đối của mục. */
  file: string;
  /** Loại sự kiện. */
  kind: WebArtistEventKind;
  /** Thông điệp lỗi. */
  message: string;
}

/** Số mục còn chờ và tổng của một video. */
export interface WebArtistQueueState {
  /** Mục chưa có ảnh. */
  pending: number;
  /** Tổng mục. */
  total: number;
}
