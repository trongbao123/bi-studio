import type { Video } from "@/db/schema";
import type { CliStatus } from "@/lib/ai/cli-status";
import type { WebWriteEvent } from "@/lib/story/web-writer-log";
import type { FaultFix } from "./enums/FaultFix.enum";
import type { MonitorStage } from "./enums/MonitorStage.enum";
import type { MonitorState } from "./enums/MonitorState.enum";
import type { NeedKind } from "./enums/NeedKind.enum";
import type { ScheduleState } from "./enums/ScheduleState.enum";
import type { VerdictTone } from "./enums/VerdictTone.enum";

/** Việc vẽ trên trình duyệt của một video. */
export interface WebArtFacts {
  /** Số ảnh đã xong. */
  done: number;
  /** Tổng số ảnh. */
  total: number;
  /** Số lần lỗi nhiều nhất của một ảnh còn chờ. */
  attempts: number;
  /** Lỗi gần nhất của ảnh đó. */
  lastError: string;
  /** Các mốc xong ảnh. */
  doneAt: Date[];
  /** Mốc ảnh còn chờ được xếp hàng sớm nhất. */
  pendingSince: Date;
  /** Lần cuối hàng vẽ của video thay đổi. */
  activityAt: Date;
}

/** Việc làm tiêu đề, mô tả trên trình duyệt còn chờ. */
export interface WebTextFacts {
  /** Lỗi gần nhất extension báo. */
  lastError: string;
  /** Lần cuối bản ghi thay đổi. */
  activityAt: Date;
  /** Lúc bắt đầu chờ. */
  pendingSince: Date;
}

/** Một video như trang Tình trạng cần đọc. */
export interface MonitorVideo {
  /** Video. */
  id: number;
  /** Số chương. */
  chapterNumber: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Bộ truyện còn bật tự viết. */
  isSeriesRunning: boolean;
  /** Chưa có video mới hơn cùng loại của chương này. */
  isLatest: boolean;
  /** Trạng thái video. */
  status: Video["status"];
  /** Trạng thái đăng. */
  uploadStatus: Video["uploadStatus"];
  /** Lỗi hoặc lý do chờ. */
  error: string | null;
  /** Lỗi đăng. */
  uploadError: string | null;
  /** Đã có trên YouTube. */
  hasYoutube: boolean;
  /** Đã có bản xuất. */
  hasExport: boolean;
  /** Giờ hẹn đăng. */
  publishAt: Date | null;
  /** Lần ghi gần nhất, cũng là nhịp tim khi đang dựng. */
  updatedAt: Date;
  /** `videos.progress` thô, chuẩn hoá khi đọc. */
  progress: unknown;
  /** Lượt dựng này không ghi nhịp tim. */
  isHeartbeatFree: boolean;
  /** Việc vẽ trên trình duyệt. */
  webArt: WebArtFacts | null;
  /** Việc chữ trên trình duyệt. */
  webText: WebTextFacts | null;
}

/** Dữ liệu thô của một lượt đọc trang. */
export interface MonitorFacts {
  /** Video đang làm, hỏng, chờ duyệt và vừa xong. */
  videos: MonitorVideo[];
  /** Lần cuối extension trong Chrome gọi Studio. */
  browserSeenAt: Date | null;
  /** Chủ kênh đang tạm dừng AI. */
  isPaused: boolean;
  /** Số chương chờ viết trên web. */
  writeQueue: number;
  /** Nhật ký viết trên web. */
  writeLog: WebWriteEvent[];
  /** Kết quả gọi thử các gói AI. */
  cli: CliStatus;
}

/** Trạng thái và chặng của một video. */
export interface Classification {
  /** Tình trạng. */
  state: MonitorState;
  /** Chặng đang đứng. */
  stage: MonitorStage;
  /** Số đã xong của chặng, khi đếm được. */
  done: number | null;
  /** Tổng của chặng, khi đếm được. */
  total: number | null;
  /** Đang ghép bản cuối, đoạn không báo số. */
  isJoining: boolean;
  /** Ước lượng phút còn lại của riêng bước. */
  etaMinutes: number | null;
  /** Việc chủ kênh phải làm. */
  need: NeedKind | null;
  /** Số phút đứng yên. */
  idleMinutes: number;
  /** Máy dựng đã tắt giữa chừng. */
  isMachineDead: boolean;
  /** Đang chờ hạn mức AI. */
  isWaitingQuota: boolean;
}

/** Tình trạng giờ hẹn đăng. */
export interface Schedule {
  /** Kịp hay trễ. */
  state: ScheduleState;
  /** Số giờ còn lại, âm khi đã trễ. */
  hoursLeft: number | null;
}

/** Một dòng video đang làm. */
export interface MonitorJob {
  /** Video. */
  id: number;
  /** Số chương. */
  chapterNumber: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Giờ hẹn đăng. */
  publishAt: Date | null;
  /** Trạng thái video. */
  status: Video["status"];
  /** Trạng thái và chặng. */
  classification: Classification;
  /** Kịp lịch. */
  schedule: Schedule;
}

/** Một mục hỏng thật. */
export interface MonitorFault {
  /** Video. */
  videoId: number;
  /** Tên lỗi. */
  title: string;
  /** Vì sao và nên làm gì. */
  why: string;
  /** Tên truyện của video. */
  videoTitle: string;
  /** Khoá kênh. */
  channel: string;
  /** Chi tiết gốc cho người sửa máy. */
  detail: string | null;
  /** Nút sửa. */
  fix: FaultFix;
  /** Chữ trên nút. */
  fixLabel: string;
}

/** Câu kết luận đầu trang. */
export interface Verdict {
  /** Giọng. */
  tone: VerdictTone;
  /** Câu chính. */
  headline: string;
  /** Câu giải thích. */
  detail: string;
  /** Cần mở Chrome. */
  needsBrowser: boolean;
  /** Đang tạm dừng AI. */
  isPaused: boolean;
}

/** Một dòng ở mục Vừa xong. */
export interface FeedEntry {
  /** Lúc xảy ra. */
  at: Date;
  /** Chuyện gì. */
  text: string;
}

/** Số đếm một nhóm video kèm video đầu tiên để dẫn sang. */
export interface VideoTally {
  /** Số video. */
  count: number;
  /** Video đầu tiên. */
  firstId: number | null;
}

/** Tình hình Chrome và hàng việc của nó. */
export interface BrowserPanel {
  /** Chrome còn hỏi việc. */
  isPresent: boolean;
  /** Số phút từ lần hỏi cuối; null khi chưa thấy lần nào. */
  seenMinutes: number | null;
  /** Số chương chờ viết. */
  pendingWrites: number;
  /** Số ảnh chờ vẽ. */
  pendingImages: number;
  /** Số video chờ tiêu đề, mô tả. */
  pendingTexts: number;
}

/** Toàn bộ nội dung trang tính từ dữ liệu trong DB. */
export interface MonitorBoard {
  /** Câu kết luận. */
  verdict: Verdict;
  /** Video đang làm, đã cắt theo số hiện. */
  jobs: MonitorJob[];
  /** Tổng video đang làm. */
  jobTotal: number;
  /** Mục hỏng thật. */
  faults: MonitorFault[];
  /** Số video cũ bị dừng. */
  oldCount: number;
  /** Video dựng xong chờ duyệt. */
  review: VideoTally;
  /** Kịch bản bị giữ. */
  held: VideoTally;
  /** Vừa xong. */
  feed: FeedEntry[];
  /** Chrome. */
  browser: BrowserPanel;
}
