import type { FootballEdition } from "./enums/FootballEdition.enum";
import type { PremierLeagueFixture, PremierLeagueResult } from "./fixtures";
import type { ListedResult } from "./script-prompts";

/** Một đoạn lời đọc; `ScriptSegment` của bước viết gán được thẳng vào đây. */
export interface FootballNarrationSegment {
  /** Loại đoạn (`SEGMENT_KINDS`). */
  kind: string;
  /** Mã tin của đoạn. */
  storyIds: string[];
  /** Lời đọc. */
  text: string;
}

/** Một tin được phát; `FootballPick` của bước biên tập gán được thẳng vào đây, tin nặng nhất đứng đầu. */
export interface FootballSceneStory {
  /** Mã các tin gộp. */
  storyIds: string[];
  /** Tít tin. */
  headline: string;
  /** Tên các báo đưa tin. */
  outlets: string[];
  /** Phân loại chuyển nhượng (`TransferState`). */
  transfer: string;
  /** Mảng tin (`FootballRegion`). */
  region?: string;
  /** Tin tòa án, kỷ luật. */
  court?: boolean;
  /** Tin chưa được xác nhận. */
  unconfirmed?: boolean;
  /** Mức nhạy cảm (`SensitivityLevel`). */
  sensitivity?: string;
}

/** Một tranh minh hoạ do người cung cấp cho một tin. */
export interface FootballIllustration {
  /** Mã tin được minh hoạ. */
  storyId: string;
  /** Đường dẫn file ảnh trên máy dựng. */
  file: string;
}

/** Đầu vào của bước dựng một bản tin. */
export interface FootballScriptInput {
  /** Ngày phát theo giờ VN, `YYYY-MM-DD`. */
  date: string;
  /** Khung phát. */
  edition: FootballEdition;
  /** Tiêu đề bản tin. */
  title: string;
  /** Các đoạn theo thứ tự đọc. */
  segments: FootballNarrationSegment[];
  /** Các tin được phát. */
  stories: FootballSceneStory[];
  /** Kết quả FPL đã đưa vào hồ sơ. */
  results: PremierLeagueResult[];
  /** Tỉ số giải khác đã được ít nhất hai báo xác nhận. */
  confirmedResults?: ListedResult[];
  /** Tranh minh hoạ tuỳ chọn; tin không có tranh thì dựng hình vector. */
  illustrations?: FootballIllustration[];
  /** Trận sắp đá. */
  upcoming: PremierLeagueFixture[];
  /** Mọi trận cả mùa từ FPL; thiếu thì không dựng bảng xếp hạng. */
  fixtures?: PremierLeagueFixture[];
}

/** Một dòng phụ đề trên dòng thời gian video. */
export interface SceneCue {
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Chữ. */
  text: string;
}

/** Mốc giọng đọc của một đoạn lời đọc. */
export interface SegmentTiming {
  /** Giây bắt đầu đoạn. */
  start: number;
  /** Giây kết thúc đoạn. */
  end: number;
  /** Phụ đề của đoạn. */
  cues: SceneCue[];
}
