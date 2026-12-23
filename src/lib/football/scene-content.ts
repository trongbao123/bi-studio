import type { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { SceneArt } from "./scene-art-choice";
import type { TableRow } from "./scene-table";

/** Một trận trên thẻ tỉ số hoặc lịch đấu. */
export interface SceneMatch {
  /** Đội chủ nhà theo FPL. */
  home: string;
  /** Đội khách theo FPL. */
  away: string;
  /** Bàn của chủ nhà; `null` khi chưa đá. */
  homeScore: number | null;
  /** Bàn của đội khách; `null` khi chưa đá. */
  awayScore: number | null;
  /** Giờ đá theo giờ VN; trận giải khác chỉ có ngày. */
  when: string;
  /** Mã hai đội, chủ nhà trước. */
  teams?: string[];
  /** Biết chắc đội nào đá sân nhà. */
  venueKnown?: boolean;
  /** Loạt luân lưu. */
  penalties?: { home: number; away: number } | null;
  /** Tên giải của trận ngoài FPL. */
  league?: string;
  /** Các báo đã nêu tỉ số. */
  sources?: string[];
}

/** Nội dung vẽ của một cảnh, chưa gắn thời gian. */
export interface SceneContent {
  /** Kiểu cảnh. */
  kind: FootballSceneKind;
  /** Nhãn góc trái. */
  badge: string;
  /** Tít. */
  title: string;
  /** Chữ ngoài tít. */
  body: string;
  /** Nguồn. */
  note: string;
  /** Trận trên thẻ. */
  matches: SceneMatch[];
  /** Hàng bảng xếp hạng. */
  rows: TableRow[];
  /** Dữ liệu vẽ hình. */
  art: SceneArt;
  /** Màu chủ đạo. */
  theme: string;
  /** File tranh của cảnh tranh toàn khung. */
  illustration?: string;
}

/** Khúc lời đọc của một cảnh. */
export interface SegmentPart {
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Các câu đang đọc. */
  text: string;
}

/** Dựng nội dung một cảnh từ khúc đang đọc và các kiểu hình đã dùng. */
export type SceneMaker = (request: { part: SegmentPart; history: FootballSceneKind[] }) => SceneContent;

/** Nội dung trống của một kiểu cảnh. */
export function emptyContent({ kind, theme }: { kind: FootballSceneKind; theme: string }): SceneContent {
  const art = { teams: [], dashed: false };

  return { kind, theme, art, badge: "", title: "", body: "", note: "", matches: [], rows: [] };
}
