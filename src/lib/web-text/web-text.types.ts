import type { z } from "zod";
import type { Chapter, VideoMeta } from "@/db/schema";
import type { WebTextStatus } from "./enums/WebTextStatus.enum";

/** Một lời gọi AI mà browser phải làm. */
export interface WebTextStep {
  /** Vị trí trong chuỗi phát lại, từ 0. */
  index: number;
  /** Job AI (`seo`, `fact-check`). */
  job: string;
  /** System prompt. */
  system: string;
  /** Prompt người dùng. */
  prompt: string;
  /** Khuôn câu trả lời. */
  schema: z.ZodType;
}

/** Phần metadata đã dựng mà hàng việc cần đọc; bản lưu còn đủ mọi trường của `videoMeta`. */
export type WebTextResult = Partial<Pick<VideoMeta, "title" | "metadataIssues" | "lifePublicationAudit">>;

/** Kết quả một lượt phát lại: hoặc còn bước phải làm, hoặc đã có metadata. */
export interface WebTextReplay {
  /** Bước còn thiếu câu trả lời. */
  step?: WebTextStep;
  /** Metadata đã dựng xong. */
  result?: WebTextResult;
}

/** Video đang xếp hàng có thể cần metadata làm trên browser. */
export interface WebTextCandidate {
  /** Video. */
  videoId: number;
  /** Trạng thái video. */
  status: string;
  /** Mã YouTube nếu đã đăng. */
  youtubeVideoId: string | null;
  /** Thời lượng bản đã xuất, null khi chưa xuất lần nào. */
  durationSec: number | null;
  /** Metadata đang lưu. */
  meta: VideoMeta | null;
  /** Chương. */
  chapterId: number;
  /** Tên chương. */
  chapterTitle: string;
  /** Lời kể; chỉ được kéo về khi có bản chủ kênh đã duyệt phải đối chiếu, còn lại rỗng. */
  content: string;
  /** sha256 của lời kể, tính ở DB để không phải kéo truyện. */
  contentDigest: string;
  /** Chương đã có chữ. */
  hasStory: boolean;
  /** Hồ sơ người kể. */
  elderProfile: Chapter["elderProfile"];
  /** Lần sửa chương gần nhất. */
  chapterUpdatedAt: Date;
  /** Kênh. */
  channel: string;
  /** Thể loại bộ truyện. */
  genre: string;
  /** Số chương gộp một tập. */
  episodeChapters: number;
}

/** Bản ghi việc metadata của một video trong `app_settings`. */
export interface WebTextRecord {
  /** Video. */
  videoId: number;
  /** Dấu nội dung truyện mà các câu trả lời thuộc về. */
  storyHash: string;
  /** Số lần ghi, để hai lượt ghi song song không đè nhau. */
  revision: number;
  /** Chỉ `pending` mới chặn render; `spent` sẽ được làm lại. */
  status: WebTextStatus;
  /** Câu trả lời đã đạt khuôn, theo thứ tự bước. */
  answers: unknown[];
  /** Số câu đã nhận, tính cả câu sai. */
  answerCount: number;
  /** Số câu sai liên tiếp của bước hiện tại. */
  badAnswers: number;
  /** Số lượt liên tiếp extension không lấy được câu trả lời. */
  siteFailures: number;
  /** Số lần liên tiếp phát lại bị lỗi. */
  replayFailures: number;
  /** Mã lượt đang chờ; rỗng khi chưa giao. */
  turnId: string;
  /** Mã lượt vừa xử lý, để nhận ra gửi trùng. */
  lastTurnId: string;
  /** Số thứ tự bước đang chờ, từ 1. */
  step: number;
  /** Job AI của bước đang chờ. */
  job: string;
  /** Lúc bắt đầu chờ. */
  createdAt: string;
  /** Đã bắn render sau khi xong. */
  dispatched: boolean;
  /** Lỗi gần nhất extension báo. */
  lastError: string;
  /** Metadata đã dựng. */
  result?: WebTextResult;
}

/** Một lượt ghi đè có điều kiện. */
export interface WebTextRecordWrite {
  /** Bản mới. */
  record: WebTextRecord;
  /** Chỉ ghi khi bản đang lưu còn đúng số này. */
  expectedRevision: number;
}

/** Một lượt giữ chỗ. */
export interface WebTextLease {
  /** Video. */
  videoId: number;
  /** Bây giờ. */
  now: Date;
}

/** Nơi lưu việc chữ. */
export interface WebTextStore {
  /** Công tắc metadata qua browser. */
  isEnabled(): Promise<boolean>;
  /** Video chuyện đời đang xếp hàng. */
  listCandidates(videoIds?: number[]): Promise<WebTextCandidate[]>;
  /** Bản ghi việc của đúng các video này. */
  listRecords(videoIds: number[]): Promise<WebTextRecord[]>;
  /** Lời kể của các chương cần xét bằng chứng. */
  loadStories(videoIds: number[]): Promise<Map<number, string>>;
  /** Một bản ghi. */
  findRecord(videoId: number): Promise<WebTextRecord | null>;
  /** Tạo bản ghi nếu chưa có. */
  insertRecord(record: WebTextRecord): Promise<void>;
  /** Ghi đè nếu bản ghi còn đúng `expectedRevision`. */
  replaceRecord(write: WebTextRecordWrite): Promise<boolean>;
  /** Xoá bản ghi. */
  deleteRecord(videoId: number): Promise<void>;
  /** Giữ chỗ cho một extension. */
  claimLease(lease: WebTextLease): Promise<boolean>;
  /** Gia hạn giữ chỗ. */
  refreshLease(lease: WebTextLease): Promise<void>;
  /** Nhả giữ chỗ. */
  releaseLease(videoId: number): Promise<void>;
}

/** Phụ thuộc của phần bản ghi. */
export interface WebTextRecordDeps {
  /** Nơi lưu. */
  store: WebTextStore;
  /** Đồng hồ. */
  now: () => Date;
}

/** Việc giao cho extension. */
export interface WebTextJob {
  /** Video. */
  videoId: number;
  /** Mã lượt. */
  turnId: string;
  /** Tên chương để hiện trên popup. */
  title: string;
  /** Số thứ tự bước, từ 1. */
  step: number;
  /** Nguyên văn gửi vào ô chat. */
  prompt: string;
  /** true = gửi tiếp trong khung chat đang mở (lượt sửa). */
  sameChat: boolean;
}

/** Studio trả lời sau mỗi câu trả lời. */
export interface WebTextReply {
  /** Hết việc cho video này. */
  done: boolean;
  /** Lượt kế. */
  job?: WebTextJob;
  /** Đã lùi về AI dòng lệnh. */
  fallback?: boolean;
}
