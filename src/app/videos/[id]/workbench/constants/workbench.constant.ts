import { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { WorkbenchTone } from "../enums/WorkbenchTone.enum";
import type { WorkbenchChip } from "../primary-action";

/** Các mức thu phóng của timeline, pixel mỗi giây. */
export const ZOOM_LEVELS: readonly number[] = [3, 6, 12, 24];

/** Bề rộng mong muốn của câu trung bình khi chọn mức thu phóng mặc định, pixel. */
export const TARGET_CUE_WIDTH_PX = 64;

/** Mức thu phóng tự tính nhỏ nhất, pixel mỗi giây. */
export const MIN_AUTOMATIC_SCALE = 6;

/** Mức thu phóng tự tính lớn nhất, pixel mỗi giây. */
export const MAX_AUTOMATIC_SCALE = 24;

/** Mức thu phóng mặc định khi không có câu để tính, pixel mỗi giây. */
export const FALLBACK_SCALE = 12;

/** Dưới bề rộng này khối chỉ hiện số thứ tự, pixel. */
export const NARROW_BLOCK_PX = 48;

/** Bề rộng tối thiểu của một khối trên làn, pixel, để khối ngắn vẫn bấm được. */
export const MIN_BLOCK_WIDTH_PX = 24;

/** Khoảng cách mục tiêu giữa hai mốc trên thước, pixel. */
export const RULER_SPACING_PX = 100;

/** Bội số của giây mà mốc thước làm tròn tới. */
export const RULER_STEP_SECONDS = 5;

/** Tỉ lệ bề rộng cửa sổ mà kim đứng cách mép trái khi phải kéo kim vào cửa sổ. */
export const NEEDLE_LEAD_RATIO = 0.25;

/** Hệ số làm tròn một chữ số thập phân. */
export const TENTH_SCALE = 10;

/** Chữ nút xuất video. */
export const EXPORT_LABEL = "Xuất video";

/** Chữ nút chính theo việc duyệt hoặc đăng được phép. */
export const REVIEW_LABEL: Record<EditorPublishKind, string> = {
  [EditorPublishKind.Approve]: "Duyệt và đăng",
  [EditorPublishKind.Publish]: "Đăng bản đã dựng",
};

/** Lý do nút khoá khi một thao tác khác đang chạy. */
export const BUSY_REASON = "Đang thực hiện thao tác, chờ một chút.";

/** Chip khi lượt xuất đang chờ runner nhận. */
export const CHIP_EXPORT_QUEUED: WorkbenchChip = { tone: WorkbenchTone.Run, text: "Đang chờ runner" };

/** Chip khi runner đang xuất video. */
export const CHIP_EXPORT_RUNNING: WorkbenchChip = { tone: WorkbenchTone.Run, text: "Đang xuất video" };

/** Chip khi lượt xuất gần nhất lỗi mà chỉnh sửa vẫn chưa nằm trong bản xuất. */
export const CHIP_EXPORT_FAILED: WorkbenchChip = { tone: WorkbenchTone.Bad, text: "Xuất video lỗi" };

/** Chip khi còn chỉnh sửa chưa nằm trong bản xuất. */
export const CHIP_UNEXPORTED: WorkbenchChip = { tone: WorkbenchTone.Warn, text: "Có thay đổi chưa xuất" };

/** Chip theo giai đoạn của video khi không có lượt xuất hay thay đổi nào đáng nói. */
export const CHIP_BY_PHASE: Record<VideoPhase, WorkbenchChip> = {
  [VideoPhase.Rendering]: { tone: WorkbenchTone.Run, text: "Đang dựng" },
  [VideoPhase.Failed]: { tone: WorkbenchTone.Bad, text: "Lỗi dựng" },
  [VideoPhase.Review]: { tone: WorkbenchTone.Warn, text: "Chờ duyệt" },
  [VideoPhase.Scheduled]: { tone: WorkbenchTone.Done, text: "Đã duyệt, chờ đăng" },
  [VideoPhase.Published]: { tone: WorkbenchTone.Done, text: "Đã đăng" },
};

/** Tham số URL chọn đoạn. */
export const SEGMENT_PARAM = "seg";

/** Tham số URL chọn câu. */
export const CUE_PARAM = "cue";

/** Tham số URL lọc bối cảnh trong kho clip. */
export const SCENE_PARAM = "scene";

/** Số nguyên không âm viết bằng chữ số thập phân, không dấu, không phần lẻ. */
export const NON_NEGATIVE_INTEGER = /^\d+$/u;

/** Gốc giả để phân tích đường dẫn tương đối bằng `URL`; không bao giờ xuất hiện trong kết quả. */
export const HREF_PARSE_ORIGIN = "http://workbench.local";

/** Khoảng tối thiểu giữa hai lần cập nhật đồng hồ trong lúc phát, mili giây (tối đa 4 lần mỗi giây). */
export const CLOCK_INTERVAL_MS = 250;

/** Lời báo khi trình duyệt từ chối phát nguồn media. */
export const PLAY_FAILED_MESSAGE = "Chưa phát được nguồn media. Hãy kiểm tra kết nối và thử lại.";

/** Tham số URL chọn đoạn từ một cảnh của EDL. */
export const SHOT_PARAM = "shot";

/** Tham số URL chỉ bản xuất theo cách gọi mới. */
export const ASSET_PARAM = "asset";

/** Tham số URL chỉ bản xuất theo cách gọi cũ. */
export const VERSION_PARAM = "v";

/** Chữ lối tắt trên dải trạng thái tới câu cần đọc lại đầu tiên. */
export const JUMP_TO_RETELL_LABEL = "Tới câu cần đọc lại đầu tiên";

/** Cỡ biểu tượng trên dải trạng thái, pixel. */
export const STRIP_ICON_SIZE = 16;

/** Chữ dải trạng thái khi lượt xuất gần nhất lỗi. */
export const JOB_FAILED_TEXT = "Xuất video thất bại";

/** Số đoạn tối đa được kể tên trong câu "cần đọc lại" của dải trạng thái. */
export const MAX_NAMED_SEGMENTS = 3;

/** Chữ khi chưa có bản lưu nào của Chuyện đời. */
export const NO_SAVE_TEXT = "Chưa có bản lưu mới";

/** Chip khi QC đã soát đúng bản đang xem. */
export const REVIEWED_TEXT = "Đã soát";

/** Chip khi QC chưa soát bản đang xem. */
export const UNREVIEWED_TEXT = "Chưa soát";

/** Lối vào tab Nâng cao của trang video. */
export const ADVANCED_TAB_QUERY = "?tab=advanced";

/** Lối vào tab Đoàn phim của trang video. */
export const CREW_TAB_QUERY = "?tab=crew";

/** Đích nút quay về danh sách Truyện. */
export const STORIES_HREF = "/stories";

/** Tên tệp khi tải bản dài về. */
export const DOWNLOAD_FILE_NAME = "long.mp4";

/** Lời báo khi thao tác của xưởng lỗi ngoài dự kiến. */
export const ACTION_FAILED_MESSAGE = "Thao tác chưa hoàn tất. Hãy tải lại rồi thử lại.";

/** Thời lượng tối đa, giây, để trình duyệt còn đo được dạng sóng. */
export const MAX_WAVEFORM_SECONDS = 900;

/** Giờ tối thiểu một bản dựng dài để đồng hồ thêm phần giờ: một giờ tính bằng giây. */
export const SECONDS_PER_HOUR = 3600;

/** Chữ ở làn Cảnh khi video chưa có đoạn nào. */
export const NO_SEGMENTS_LABEL = "Chưa có đoạn nào. Dải đoạn sẽ hiện khi máy bắt đầu đọc giọng hoặc dựng cảnh.";

/** Chữ trên khối cảnh khi video đã dựng xong mà chưa có chỉ mục khung hình. */
export const FRAMES_MISSING_TEXT = "Chưa có khung hình";

/** Chữ trên khối giọng khi lời khác bản thu gần nhất. */
export const RETELL_BLOCK_TEXT = "Cần đọc lại";

/** Chữ ở làn Nhạc khi không có thông tin âm thanh. */
export const NO_AUDIO_INFO_TEXT = "Chưa có thông tin âm thanh";

/** Chữ ở làn Giọng khi chưa có bản thu. */
export const NO_RECORDING_TEXT = "Chưa có bản thu";

/** Chữ ở làn Giọng của video kênh khác chỉ có bản thu liền. */
export const NARRATOR_TEXT = "Giọng người kể";

/** Câu khi bản dựng quá dài để đo dạng sóng trên trình duyệt. */
export const WAVEFORM_TOO_LONG_TEXT = "Bản dựng quá dài để đo dạng sóng trên trình duyệt.";

/** Nhãn làn theo thứ tự hiển thị. */
export const LANE_LABELS = { scene: "Cảnh", voice: "Giọng", script: "Kịch bản", music: "Nhạc" } as const;

/** Chiều ngang cửa sổ nhìn của timeline khi chưa đo được (render phía server), pixel. */
export const DEFAULT_VIEW_WIDTH_PX = 800;

/** Nhãn nút Ẩn/Hiện làn. */
export const LANE_TOGGLE_LABEL = "Ẩn hoặc hiện làn";

/** Tiêu đề khung trình phát khi chưa có video. */
export const STAGE_EMPTY_TITLE = "Chưa có video để xem";

/** Tiêu đề khung trình phát khi không mở được video. */
export const STAGE_FAILED_TITLE = "Chưa mở được video";

/** Hướng dẫn khi không mở được video. */
export const STAGE_FAILED_HINT = "Tệp video chưa tải được. Tải lại trang, hoặc dựng lại nếu vẫn lỗi.";

/** Lý do nút Phát đoạn này bị khoá. */
export const PLAY_SEGMENT_LOCKED_REASON = "Phát được khi video đã dựng xong và đoạn có mốc giờ.";

/** Phần trăm đầy đủ. */
export const FULL_PERCENT = 100;

/** Nhãn mặc định của giọng người kể khi dữ liệu không ghi tên giọng. */
export const NARRATOR_DEFAULT_LABEL = "Giọng người kể";

/** Chữ khi video không có ảnh nhân vật riêng. */
export const NO_PORTRAITS_TEXT = "Video này không có ảnh nhân vật riêng.";

/** Tên file bản thu giọng trên Release. */
export const NARRATION_FILE = "narration.m4a";

/** Lý do ghi chú đoạn bị khoá khi video chưa ở bước chờ chủ kênh duyệt. */
export const NOTE_LOCKED_BY_STATE = "Ghi chú đoạn dùng được khi video chờ bạn duyệt.";

/** Lý do ghi chú đoạn bị khoá khi đoạn chưa có mốc giờ. */
export const NOTE_LOCKED_BY_TIMECODE = "Đoạn này chưa có mốc giờ nên chưa ghi chú được.";

/** Chữ khoảng giờ của đoạn chưa có mốc giờ. */
export const NO_TIMECODE_TEXT = "Chưa có mốc giờ";

/** Chữ chip khi đoạn cần đọc lại mà không có câu theo thời gian. */
export const SEGMENT_RETELL_TEXT = "Cần đọc lại";

/** Số dòng của ô ghi chú theo đoạn. */
export const NOTE_ROWS = 3;

/** Gợi ý trong ô ghi chú theo đoạn. */
export const NOTE_PLACEHOLDER = "Ví dụ: ảnh lệch, câu đọc sai…";

/** Ba bước kế tiếp hiện trong khung xem trước khi video chưa có nguồn dựng. */
export const NO_SOURCE_NEXT_STEPS: readonly string[] = [
  "Làm việc đang chờ bạn ở cột bên phải hoặc nút chính trên thanh trên",
  "Máy đọc giọng và chia mốc đoạn",
  "Máy dựng cảnh, khung xem trước hiện ngay ở đây",
];

/** Cỡ biểu tượng ở đầu khung trống của vùng giữa. */
export const NO_SOURCE_ICON_SIZE = 22;
