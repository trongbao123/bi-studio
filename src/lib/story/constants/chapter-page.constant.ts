import { ChapterActState } from "../enums/ChapterActState.enum";
import { ChapterFlowDetail } from "../enums/ChapterFlowDetail.enum";
import { ChapterFlowStatus } from "../enums/ChapterFlowStatus.enum";
import { ChapterPageState } from "../enums/ChapterPageState.enum";
import { ChapterSideTab } from "../enums/ChapterSideTab.enum";
import { ChapterStageView } from "../enums/ChapterStageView.enum";
import { ChapterCastTrait } from "../enums/ChapterCastTrait.enum";

/** Trạng thái mà form sửa chữ bị tắt. */
export const CHAPTER_TEXT_LOCKED_STATES: readonly ChapterPageState[] = [ChapterPageState.Writing, ChapterPageState.Held, ChapterPageState.Approved];

/** Nhãn nút chính khi AI đang viết nhưng chưa biết phần nào. */
export const CHAPTER_WRITING_LABEL = "Đang viết…";

/** Nhãn nút chính theo từng việc. */
export const CHAPTER_PRIMARY_LABELS = {
  rewrite: "Viết lại",
  write: "Viết chương",
  saveHeld: "Lưu và dựng lại",
  approve: "Duyệt chương",
  viewVideo: "Xem video",
} as const;

/** Lý do nút duyệt bị tắt khi chương chưa có chữ. */
export const CHAPTER_NO_CONTENT_REASON = "Chương chưa có chữ để duyệt.";

/** Nhãn tiếng Việt của từng đặc điểm nhân vật. */
export const CHAPTER_CAST_TRAIT_LABELS: Record<ChapterCastTrait, string> = {
  [ChapterCastTrait.Want]: "Muốn",
  [ChapterCastTrait.Need]: "Cần",
  [ChapterCastTrait.Fear]: "Sợ",
  [ChapterCastTrait.Flaw]: "Điểm yếu",
};

/** Số dòng tối đa của danh sách chương trước khi chuyển sang cửa sổ quanh chương hiện tại. */
export const CHAPTER_LIST_MAX_ROWS = 300;

/** Số chương mỗi bên của cửa sổ quanh chương hiện tại. */
export const CHAPTER_LIST_WINDOW_RADIUS = 30;

/** Mã form sửa kịch bản của chương Held; nút lưu ở thanh trên gắn vào form này. */
export const HELD_EDIT_FORM_ID = "edit-held";

/** Sự kiện trình duyệt báo form Held đang lưu hay đã xong, `detail` là true khi đang lưu. */
export const HELD_PENDING_EVENT = "held-edit-pending";

/** Nhãn nút lưu khi form Held đang gửi. */
export const HELD_SAVING_LABEL = "Đang lưu…";

/** Múi giờ hiển thị giờ của dải quy trình chương. */
export const CHAPTER_FLOW_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Nhãn bước Viết của truyện chuyện đời có năm hồi. */
export const CHAPTER_FLOW_WRITE_LIFE_LABEL = "Viết (5 hồi)";

/** Nhãn bước Viết của truyện không có hồi. */
export const CHAPTER_FLOW_WRITE_LABEL = "Viết";

/** Nhãn tiếng Việt của chín bước dải quy trình, theo thứ tự. */
export const CHAPTER_FLOW_LABELS = ["Dàn ý", "Viết", "Doctor", "Duyệt", "Giọng đọc", "Ảnh cảnh", "Dựng phim", "QC", "Đăng YouTube"] as const;

/** Số mili giây mỗi giây. */
export const MS_PER_SECOND = 1000;

/** Liên kết trang chi tiết video trên YouTube Studio; `{id}` là mã video YouTube. */
export const YOUTUBE_STUDIO_VIDEO_URL = "https://studio.youtube.com/video/{id}/edit";

/** Từ độ rộng khung này trở lên sách mở hai trang (đủ để mỗi trang giữ chữ 17,5px). */
export const BOOK_SPREAD_MIN_WIDTH = 1100;

/** Bề rộng tối đa của một trang khi sách chỉ mở một trang, pixel; rộng hơn thì căn giữa. */
export const BOOK_SINGLE_MAX_PAGE_WIDTH = 680;

/** Số trang tối đa của MỘT đoạn dàn trang; chỉ chặn bố cục lỗi, không giới hạn độ dài cả sách. */
export const BOOK_MAX_CHUNK_PAGES = 400;

/** Số từ tối đa của một đoạn dàn trang lười (mỗi lần chỉ dựng một đoạn). */
export const BOOK_CHUNK_WORDS = 3500;

/** Lề ngang nhỏ nhất và lớn nhất của một trang sách, pixel. */
export const BOOK_PAD_X_RANGE = { min: 32, max: 52 } as const;

/** Tỷ lệ lề ngang theo bề rộng khung: hai trang và một trang. */
export const BOOK_PAD_X_RATIO = { spread: 0.035, single: 0.07 } as const;

/** Lề trên và lề dưới của vùng chữ, pixel. */
export const BOOK_PAD_Y = 48;

/** Chiều cao nhỏ nhất của vùng chữ, pixel. */
export const BOOK_MIN_VIEW_HEIGHT = 120;

/** Bề rộng nhỏ nhất của một trang, pixel. */
export const BOOK_MIN_PAGE_WIDTH = 120;

/** Cỡ chữ theo bề rộng trang: từ ngưỡng `from` trở lên dùng `size`. */
export const BOOK_FONT_STEPS = [{ from: 340, size: 17.5 }, { from: 300, size: 16 }] as const;

/** Cỡ chữ khi trang hẹp hơn mọi ngưỡng. */
export const BOOK_FONT_MIN = 15.5;

/** Quãng kéo ngang tối thiểu để lật trang, pixel. */
export const BOOK_SWIPE_MIN_PX = 50;

/** Thời gian lật trang, mili giây. */
export const BOOK_TURN_MS = 700;

/** Độ trễ chờ sau khi đổi kích thước rồi mới phân trang lại, mili giây. */
export const BOOK_RESIZE_DEBOUNCE_MS = 150;

/** Mã nút bấm của bước pipeline dựng phim trong nhật ký video. */
export const PIPELINE_RENDER_NODE = "video";

/** Số ký tự tối đa của nhãn ngắn một hồi. */
export const ACT_LABEL_MAX_CHARS = 40;

/** Số lề ngang chiếm trong bề rộng khi mở hai trang: hai lề mỗi trang. */
export const BOOK_SPREAD_PAD_COUNT = 4;

/** Số lề ngang chiếm trong bề rộng khi một trang. */
export const BOOK_SINGLE_PAD_COUNT = 2;

/** Dạng hai chữ số của Intl.DateTimeFormat. */
export const TWO_DIGIT = "2-digit";

/** Mã bước pipeline ghi tiến độ giọng đọc. */
export const PIPELINE_VOICE_NODE = "tts";

/** Mã bước pipeline ghi tiến độ ảnh cảnh. */
export const PIPELINE_IMAGES_NODE = "images";

/** Tên bốn phần của ngày giờ mà dải quy trình ghép thành "18/12 14:02". */
export const FLOW_STAMP_PARTS = { day: "day", month: "month", hour: "hour", minute: "minute" } as const;

/** Chip trạng thái của chương ở thanh trên: nhãn và tông màu. */
export const CHAPTER_STATE_CHIPS: Record<ChapterPageState, { label: string; tone: string }> = {
  [ChapterPageState.Writing]: { label: "Đang viết", tone: "run" },
  [ChapterPageState.Error]: { label: "Viết lỗi", tone: "bad" },
  [ChapterPageState.Held]: { label: "Chờ viết lại", tone: "warn" },
  [ChapterPageState.Outline]: { label: "Dàn ý", tone: "idle" },
  [ChapterPageState.PendingReview]: { label: "Chờ duyệt", tone: "warn" },
  [ChapterPageState.Approved]: { label: "Đã duyệt", tone: "ok" },
};

/** Nhãn chip của trạng thái một hồi. */
export const CHAPTER_ACT_STATE_LABELS: Record<ChapterActState, string> = {
  [ChapterActState.Done]: "Đã viết",
  [ChapterActState.Writing]: "Đang viết",
  [ChapterActState.Pending]: "Chưa viết",
  [ChapterActState.Weak]: "Cần xem",
};

/** Mô tả trạng thái một hồi cho trình đọc màn hình. */
export const CHAPTER_ACT_STATE_ARIA: Record<ChapterActState, string> = {
  [ChapterActState.Done]: "đã viết",
  [ChapterActState.Writing]: "đang viết",
  [ChapterActState.Pending]: "chưa viết",
  [ChapterActState.Weak]: "Doctor chấm yếu nhất",
};

/** Màu tông chip của trạng thái một hồi. */
export const CHAPTER_ACT_STATE_TONES: Record<ChapterActState, string> = {
  [ChapterActState.Done]: "ok",
  [ChapterActState.Writing]: "run",
  [ChapterActState.Pending]: "idle",
  [ChapterActState.Weak]: "warn",
};

/** Mô tả trạng thái một bước của dải quy trình cho trình đọc màn hình. */
export const CHAPTER_FLOW_STATUS_ARIA: Record<ChapterFlowStatus, string> = {
  [ChapterFlowStatus.Done]: "xong",
  [ChapterFlowStatus.Current]: "đang ở bước này",
  [ChapterFlowStatus.Failed]: "lỗi",
  [ChapterFlowStatus.Review]: "xong, cần xem",
  [ChapterFlowStatus.Upcoming]: "chưa tới",
};

/** Nhãn ba tab của cột phải. */
export const CHAPTER_SIDE_TAB_LABELS: Record<ChapterSideTab, string> = {
  [ChapterSideTab.Cast]: "Nhân vật",
  [ChapterSideTab.Feedback]: "Góp ý & Doctor",
  [ChapterSideTab.Tools]: "Công cụ",
};

/** Nhãn ba chế độ của cột giữa. */
export const CHAPTER_STAGE_VIEW_LABELS: Record<ChapterStageView, string> = {
  [ChapterStageView.Cards]: "Thẻ",
  [ChapterStageView.Outline]: "Dàn ý",
  [ChapterStageView.Read]: "Đọc",
};

/** Màu cố định của năm hồi trên thanh tiến độ sách. */
export const CHAPTER_ACT_COLORS: Record<number, string> = { 1: "var(--act-1)", 2: "var(--act-2)", 3: "var(--act-3)", 4: "var(--act-4)", 5: "var(--act-5)" };

/** Số nhịp tối đa hiện trong mỗi khối timeline. */
export const TIMELINE_MAX_BEATS = 2;

/** Số hồi viết bằng chữ ở trang mở hồi, theo thứ tự. */
export const BOOK_ACT_WORDS = ["MỘT", "HAI", "BA", "BỐN", "NĂM"] as const;

/** Đường cong chuyển động của tờ giấy khi lật trang. */
export const BOOK_PAGE_TURN_EASING = "cubic-bezier(.645,.045,.355,1)";

/** Tiêu đề trang dàn ý trong sách. */
export const BOOK_OUTLINE_KICKER = "Dàn ý chương";

/** Tông chip không có màu (trung tính). */
export const CHIP_TONE_IDLE = "idle";

/** Mẫu chữ dòng phụ của dải quy trình theo mã; `{x}` được thay bằng giá trị tương ứng. */
export const CHAPTER_FLOW_DETAIL_TEXT: Record<ChapterFlowDetail, string> = {
  [ChapterFlowDetail.Pending]: "–",
  [ChapterFlowDetail.Stamp]: "{at}",
  [ChapterFlowDetail.WaitWrite]: "Chờ viết",
  [ChapterFlowDetail.Writing]: "{where} · {elapsed}",
  [ChapterFlowDetail.WriteFailed]: "{where} · {elapsed}",
  [ChapterFlowDetail.DoctorPass]: "{score} · Đạt",
  [ChapterFlowDetail.DoctorLook]: "{score} · cần xem",
  [ChapterFlowDetail.DoctorFail]: "{score} · chưa đạt",
  [ChapterFlowDetail.WaitApprove]: "Chờ bạn duyệt",
  [ChapterFlowDetail.Done]: "xong",
  [ChapterFlowDetail.Running]: "Đang chạy",
  [ChapterFlowDetail.Rendering]: "Đang dựng",
  [ChapterFlowDetail.StepError]: "Lỗi",
  [ChapterFlowDetail.HeldForEdit]: "Giữ lại, chờ sửa",
  [ChapterFlowDetail.RenderFailed]: "Lỗi dựng",
  [ChapterFlowDetail.QcWaiting]: "Chờ duyệt video",
  [ChapterFlowDetail.QcHeld]: "Giữ lại",
  [ChapterFlowDetail.QcScore]: "{score} điểm",
  [ChapterFlowDetail.PublishFailed]: "Đăng lỗi",
  [ChapterFlowDetail.Published]: "Đã đăng",
  [ChapterFlowDetail.Uploading]: "Đang đăng",
  [ChapterFlowDetail.WaitPublish]: "Chờ đăng",
  [ChapterFlowDetail.Text]: "{text}",
};

/** Chữ chỉ vị trí viết khi biết hồi: "Hồi 3/5" cho đang viết, "Lỗi ở hồi 3" cho viết lỗi; thiếu hồi thì dùng câu chung. */
export const CHAPTER_FLOW_WHERE = {
  writingAct: "Hồi {act}/{total}",
  writingGeneric: "Đang viết",
  failedAct: "Lỗi ở hồi {act}",
  failedGeneric: "Viết lỗi",
} as const;

/** Nhãn tiếng Việt của trạng thái duyệt chương, đọc bởi trình đọc màn hình. */
export const CHAPTER_STATUS_ARIA: Record<string, string> = { outline: "Dàn ý", draft: "Chờ duyệt", approved: "Đã duyệt" };

/** Câu mặc định khi lượt viết lỗi mà không ghi lý do. */
export const CHAPTER_NOTE_FAILED_FALLBACK = "Không có lý do được ghi lại.";

/** Tham số query giữ chế độ giữa của trang chương (`?view=cards|outline|read`). */
export const CHAPTER_VIEW_PARAM = "view";

/** Tham số query giữ tab cột phải của trang chương (`?tab=people|review|tools`). */
export const CHAPTER_TAB_PARAM = "tab";

/** Thuộc tính ghi chỉ số đoạn dàn trang trên dòng cột chữ của sách. */
export const BOOK_CHUNK_ATTRIBUTE = "data-chunk";
