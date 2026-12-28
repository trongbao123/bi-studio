/** Khoá kênh YouTube của bộ trinh thám (Trinh Thám Nửa Đêm). */
export const DETECTIVE_CHANNEL_KEY = "trinh-tham";

/** Thể loại của bộ trinh thám. */
export const DETECTIVE_GENRE = "Trinh thám";

/** Câu báo khi một đường chung (web hoặc vòng tự động) đụng bộ trinh thám. */
export const DETECTIVE_PIPELINE_MESSAGE = "Kênh trinh thám dựng bằng bộ vẽ 2D riêng — luồng truyện chung không viết hay dựng lại cho kênh này.";

/** Lý do từ chối đường đăng không do chủ kênh duyệt. */
export const DETECTIVE_OWNER_ONLY_MESSAGE = "Video trinh thám chỉ đăng khi chủ kênh bấm duyệt.";

type DetectiveOwner = Partial<Record<"genre" | "channel", string | null>>;

/**
 * Bộ thuộc kênh trinh thám. Xét cả khoá kênh lẫn thể loại, như kênh bóng đá.
 * @param story - bộ truyện hoặc hàng đọc có thể loại/kênh
 * @returns true nếu phải để đường dựng 2D lo
 */
export const isDetectiveStory = (story: DetectiveOwner | null | undefined) =>
  story?.channel === DETECTIVE_CHANNEL_KEY || story?.genre === DETECTIVE_GENRE;
