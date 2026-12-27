import { RenderStatus } from "../../timeline/enums/RenderStatus.enum";
import { RenderPhase } from "../enums/RenderPhase.enum";
import { SectionCellState } from "../enums/SectionCellState.enum";
import { WorkbenchTone } from "../enums/WorkbenchTone.enum";

/** `videos.status` khi đang chờ máy. */
export const QUEUED_STATUS: string = RenderStatus.Queued;

/** `videos.status` khi máy đang dựng. */
export const RENDERING_STATUS: string = RenderStatus.Rendering;

/** `videos.status` khi dựng lỗi. */
export const FAILED_STATUS: string = RenderStatus.Failed;

/** Chip trạng thái theo pha. */
export const PHASE_CHIP: Record<RenderPhase, { tone: WorkbenchTone; text: string }> = {
  [RenderPhase.Waiting]: { tone: WorkbenchTone.Warn, text: "Đang chờ bạn" },
  [RenderPhase.Drawn]: { tone: WorkbenchTone.Run, text: "Đang chờ máy" },
  [RenderPhase.Queued]: { tone: WorkbenchTone.Run, text: "Đang chờ máy" },
  [RenderPhase.Preparing]: { tone: WorkbenchTone.Run, text: "Đang dựng" },
  [RenderPhase.Composing]: { tone: WorkbenchTone.Run, text: "Đang ghép video" },
  [RenderPhase.Failed]: { tone: WorkbenchTone.Bad, text: "Dựng lỗi" },
};

/** Dòng lớn của các pha không kèm số đếm. */
export const HEADLINE = {
  drawn: "Đã vẽ xong, chờ máy nhận việc",
  queued: "Đang chờ máy dựng",
  beforeVoice: "Đang chuẩn bị đọc giọng",
  voice: "Đang đọc giọng",
  drawing: "Đang vẽ ảnh",
  beforeCompose: "Đang chuẩn bị ghép",
  finishing: "Đang nối và kiểm tra",
  unrecorded: "Đang ghép video, lượt này chưa ghi từng đoạn",
  failed: "Dựng lỗi",
} as const;

/** Tên sáu bước theo đúng thứ tự của pipeline radio. */
export const STEP_LABEL = {
  story: "Viết truyện",
  voice: "Đọc giọng",
  images: "Vẽ ảnh",
  video: "Ghép video",
  check: "Kiểm tra",
  publish: "Duyệt & đăng",
} as const;

/** Chữ trước các số dưới dòng lớn. */
export const FACT_LABEL = {
  waitingSince: "Bắt đầu chờ",
  waited: "Đã chờ",
  updated: "Cập nhật lần cuối",
  composingSince: "Bắt đầu ghép",
  failedAt: "Lỗi lúc",
  average: "Trung bình",
} as const;

/** Dòng log chỉ có động từ; phải kèm tên bước mới hiểu được. */
export const BARE_LOG_TEXT: readonly string[] = ["Bắt đầu", "Xong", "Bỏ qua"];

/** Tên bước đứng trước dòng log chỉ có động từ. */
export const LOG_STEP_LABEL: Readonly<Record<string, string>> = {
  agent: STEP_LABEL.story,
  tts: STEP_LABEL.voice,
  images: STEP_LABEL.images,
  video: STEP_LABEL.video,
};

/** Câu báo lượt dựng bằng code cũ. */
export const MISSING_SECTIONS_NOTE = "Lượt dựng này chưa ghi từng đoạn";

/** Ghép quá ngần này mà chưa ghi đoạn nào thì coi là lượt không ghi từng đoạn. */
export const UNRECORDED_AFTER_MS = 600_000;

/** Ảnh chân dung người kể; mỗi lượt dựng có thể để lại một ảnh. */
export const PORTRAIT_IMAGE = /^radio-narrator-.*\.png$/u;

/** Số dòng "Máy vừa làm" hiện trên trang. */
export const RECENT_LOG_COUNT = 6;

/** File ảnh trong hàng vẽ hoặc trên release, nhận theo tên. */
export const IMAGE_KINDS: readonly { pattern: RegExp; label: string; isThumbnail: boolean }[] = [
  { pattern: /^radio-narrator-.*\.(?:png|jpg)$/u, label: "Chân dung người kể", isThumbnail: false },
  { pattern: /^radio-scenery-.*\.jpg$/u, label: "Ảnh phong cảnh", isThumbnail: false },
  { pattern: /^thumb-a\b.*\.jpg$/u, label: "Nền thumbnail A", isThumbnail: true },
  { pattern: /^thumb-b\b.*\.jpg$/u, label: "Nền thumbnail B", isThumbnail: true },
  { pattern: /^thumb-c\b.*\.jpg$/u, label: "Nền thumbnail C", isThumbnail: true },
];

/** Ảnh đã lưu trên release được hiện khi không còn hàng vẽ. */
export const RELEASE_IMAGE = /^(?:radio-narrator-.*\.png|radio-scenery-.*\.jpg|thumb-[abc]\.jpg)$/u;

/** Nhãn ảnh không nhận ra theo tên. */
export const SCENE_IMAGE_LABEL = "Ảnh cảnh";

/** Trang mở để extension vẽ. */
export const DRAWING_SITE = "https://chatgpt.com";

/** Ba việc chủ kênh làm khi máy chờ vẽ. */
export const DRAWING_STEPS: readonly string[] = [
  "Mở Chrome đã đăng nhập chatgpt.com",
  "Bấm biểu tượng extension BI Studio Web",
  "Bấm Bắt đầu rồi để yên tab đó",
];

/** Chữ cố định của màn tiến độ. */
export const PROGRESS_COPY = {
  openSite: "Mở chatgpt.com",
  nextDrawing: "Sắp vẽ",
  drawingHint: "Vẽ xong, ảnh hiện ngay tại đây và máy tự ghép tiếp.",
  noClipYet: "Đoạn đầu tiên ghép xong sẽ xem được ở đây.",
  latest: "Đoạn mới nhất",
  justDone: "vừa ghép xong",
  lowQuality: "Bản xem trước, chất lượng thấp",
  rerender: "Dựng lại từ đầu",
  editChapter: "Sửa chương",
  openChapter: "Mở chương",
  scriptDone: "Đã viết xong. Mở chương để đọc và sửa.",
  listen: "Nghe thử",
  stopListening: "Dừng nghe",
  waitingImage: "Đang chờ vẽ",
  drawnImage: "Xong",
  brokenImage: "Chưa tải được ảnh",
  playFailed: "Chưa phát được đoạn này",
  listenFailed: "Chưa phát được bản thu",
  timelineLater: "Dòng thời gian để sửa từng cảnh sẽ mở khi video dựng xong.",
} as const;

/** Chữ trong chú thích lưới đoạn theo trạng thái ô. */
export const CELL_LABEL: Record<SectionCellState, string> = {
  [SectionCellState.Viewable]: "Xem được",
  [SectionCellState.Done]: "Đã ghép, chưa có bản xem",
  [SectionCellState.Run]: "Đang ghép",
  [SectionCellState.Error]: "Lỗi",
  [SectionCellState.Todo]: "Chưa tới",
};
