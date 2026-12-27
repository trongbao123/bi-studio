/** Id AI vẽ "Vẽ trên trình duyệt" trong cài đặt AI vẽ ảnh (`ImageProviderId`). */
export const WEB_IMAGE_PROVIDER = "web" as const;

/** Tên model ghi ở cài đặt AI vẽ ảnh cho route `web`. */
export const WEB_IMAGE_MODEL = "chatgpt-web";

/** Ảnh phải lớn hơn số byte này mới hợp lệ (chặn trang lỗi/HTML bị lưu nhầm làm ảnh). */
export const WEB_IMAGE_MIN_BYTES = 10_000;

/** Ảnh extension gửi lên tối đa bấy nhiêu byte (dưới trần 4,5 MB của Vercel). */
export const WEB_IMAGE_MAX_BYTES = 4_194_304;

/**
 * Một mục vẽ được giữ cho extension bấy nhiêu mili giây; quá hạn thì giao lại.
 * Dài hơn chu kỳ vẽ xấu nhất của extension (tải tab 60 giây + ping 20 giây + chờ ảnh 8 phút + đổi JPEG + upload) để hai extension không cùng vẽ một mục.
 */
export const WEB_ARTIST_LEASE_MS = 900_000;

/** Gợi ý extension hỏi lại sau bấy nhiêu mili giây khi còn mục nhưng đang bị giữ chỗ. */
export const WEB_ARTIST_RETRY_AFTER_MS = 30_000;

/** Tiền tố khoá `app_settings` của mục trong hàng vẽ. */
export const WEB_ARTIST_ITEM_PREFIX = "web_artist:";

/** Tiền tố khoá `app_settings` của lease một mục vẽ. */
export const WEB_ARTIST_LEASE_PREFIX = "web_artist_lease:";

/** Tiền tố khoá `app_settings` chặn dispatch render hai lần cho một video. */
export const WEB_ARTIST_DISPATCH_PREFIX = "web_artist_dispatch:";

/** Độ dài tối đa của thông điệp lỗi extension báo về. */
export const WEB_ARTIST_MESSAGE_MAX = 500;

/** Mẫu đường dẫn ảnh tương đối an toàn: chữ, số, gạch, chấm, gạch chéo; đuôi .jpg. */
export const SAFE_RENDER_FILE_PATTERN = /^[\w./-]+\.jpg$/;

/** Chữ ký đầu file JPEG. */
export const JPEG_MAGIC = [0xff, 0xd8] as const;

/** Bảng mã đọc chữ ký ảnh từ byte. */
export const BYTE_TEXT_ENCODING = "ascii" as const;

/** Chữ ký PNG ("PNG" sau byte 0x89). */
export const PNG_MAGIC = "PNG";

/** Vị trí chữ ký PNG trong file. */
export const PNG_MAGIC_OFFSET = 1;

/** Chữ ký WebP (sau tiêu đề RIFF). */
export const WEBP_MAGIC = "WEBP";

/** Vị trí chữ ký WebP trong file. */
export const WEBP_MAGIC_OFFSET = 8;

/** Câu chỉ thị khung hình ngang gắn sau prompt gửi ChatGPT. */
export const WEB_PROMPT_LANDSCAPE = "Generate the image now in landscape 16:9 orientation. No text, captions, logos or watermarks in the image. Do not ask questions or add commentary; just draw it.";

/** Câu chỉ thị khung hình dọc gắn sau prompt gửi ChatGPT. */
export const WEB_PROMPT_PORTRAIT = "Generate the image now in portrait 9:16 orientation. No text, captions, logos or watermarks in the image. Do not ask questions or add commentary; just draw it.";

/** Câu chỉ thị khung vuông gắn sau prompt gửi ChatGPT. */
export const WEB_PROMPT_SQUARE = "Generate the image now in square 1:1 orientation. No text, captions, logos or watermarks in the image. Do not ask questions or add commentary; just draw it.";

/** Thông điệp khi render phải chờ extension vẽ ảnh. */
export const WEB_ARTIST_PENDING_MESSAGE = "Chờ vẽ ảnh trên trình duyệt";

/** Nhãn trạng thái của bước Dựng khi video chờ extension vẽ ảnh. */
export const WEB_ARTIST_STATE_LABEL = "Chờ vẽ ảnh";

/** Gốc API GitHub. */
export const GITHUB_API_URL = "https://api.github.com";

/** Gốc API upload asset của GitHub. */
export const GITHUB_UPLOADS_URL = "https://uploads.github.com";

/** Tiền tố tag release của một video (`video-<id>`). */
export const VIDEO_RELEASE_TAG_PREFIX = "video-";

/** Ghi chú khi tạo release từ Studio. */
export const WEB_ARTIST_RELEASE_NOTES = "Bi-Studio render";

/** Header Accept của API GitHub. */
export const GITHUB_ACCEPT_HEADER = "application/vnd.github+json";

/** Thông điệp khi thiếu cấu hình GitHub trên server. */
export const GITHUB_CONFIG_MISSING_MESSAGE = "Chưa cấu hình GH_TOKEN/GH_REPO trên server — không đẩy được ảnh lên release.";

/** Phương thức HTTP POST. */
export const HTTP_POST = "POST";

/** Kiểu nội dung ảnh server nhận từ extension. */
export const WEB_IMAGE_CONTENT_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

/** Trạng thái video giữ lại khi chờ vẽ ảnh (như hàng đợi dựng, không phải lỗi). */
export const WEB_ARTIST_QUEUED_STATUS = "queued";

/** Lỗi khi mọi AI vẽ trong Cài đặt AI đều chưa sẵn sàng trên máy chạy này. */
export const NO_IMAGE_ROUTE_MESSAGE = "Không AI vẽ nào sẵn sàng — kiểm Cài đặt AI";

/** Thông điệp khi công cụ cần ảnh ngay mà cài đặt chỉ có "Vẽ trên trình duyệt". */
export const WEB_ARTIST_IMMEDIATE_DRAW_MESSAGE = "Công cụ này cần vẽ ảnh ngay nên không dùng được 'Vẽ trên trình duyệt' — thêm AI vẽ khác ở Cài đặt AI.";

/** Hướng dẫn chủ kênh hiện cạnh thông điệp chờ vẽ. */
export const WEB_ARTIST_USER_HINT = "Mở extension BI Studio Web trên Chrome (đã đăng nhập chatgpt.com) rồi bấm Bắt đầu.";
