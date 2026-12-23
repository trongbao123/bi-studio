/** Tỉ số của giải ngoài Ngoại hạng Anh đã được ít nhất hai báo nêu khớp nhau. */
export interface ConfirmedResult {
  /** Đội chủ nhà. */
  home: string;
  /** Đội khách. */
  away: string;
  /** Bàn của đội nhà. */
  homeScore: number;
  /** Bàn của đội khách. */
  awayScore: number;
  /** Giờ bóng lăn hoặc ngày đá. */
  kickoff: Date;
  /** Tên giải. */
  league: string;
  /** Tên các báo đã nêu tỉ số. */
  sources: string[];
}
