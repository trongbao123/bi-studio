/** Loại cảnh của video bản tin. */
export enum FootballSceneKind {
  /** Mở đầu: tên bản tin và ngày. */
  INTRO = "mo-dau",
  /** Tít một tin. */
  HEADLINE = "tit",
  /** Ý chính theo lời đọc. */
  POINT = "y-chinh",
  /** Thẻ tỉ số. */
  SCORE = "ti-so",
  /** Lịch đấu. */
  FIXTURES = "lich-dau",
  /** Tin chuyển nhượng chưa chính thức. */
  RUMOUR = "tin-don",
  /** Bảng xếp hạng. */
  TABLE = "bang-xep-hang",
  /** Lời kết. */
  OUTRO = "ket",
}
