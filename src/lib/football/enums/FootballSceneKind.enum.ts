/** Loại cảnh của video bản tin; mỗi loại là một kiểu hình. */
export enum FootballSceneKind {
  /** Mở đầu: tên bản tin và ngày. */
  INTRO = "mo-dau",
  /** Chuyển mảng tin. */
  CHAPTER = "chuyen-mang",
  /** Tít một tin kèm hình. */
  HEADLINE = "tit",
  /** Tít tin chưa chính thức kèm hình. */
  RUMOUR = "tin-don",
  /** Áo đấu của đội được nêu. */
  SHIRTS = "ao-dau",
  /** Áo bay theo hướng chuyển nhượng. */
  TRANSFER = "chuyen-nhuong",
  /** Sân bóng nhìn từ trên. */
  PITCH = "san-bong",
  /** Cúp. */
  TROPHY = "cup",
  /** Ghế huấn luyện viên. */
  BENCH = "ghe-hlv",
  /** Búa toà. */
  GAVEL = "bua-toa",
  /** Túi y tế. */
  MEDICAL = "y-te",
  /** Lịch xé ngày. */
  CALENDAR = "lich",
  /** Số lớn chạy dần. */
  NUMBER = "so",
  /** Thứ hạng. */
  RANK = "thu-hang",
  /** Câu trích ngắn có nguồn. */
  QUOTE = "trich",
  /** Hình trung tính: quả bóng. */
  BALL = "qua-bong",
  /** Hình trung tính: đèn sân. */
  STADIUM = "den-san",
  /** Thẻ tỉ số. */
  SCORE = "ti-so",
  /** Lịch đấu. */
  FIXTURES = "lich-dau",
  /** Bảng xếp hạng. */
  TABLE = "bang-xep-hang",
  /** Tranh minh hoạ toàn khung. */
  ILLUSTRATION = "tranh",
  /** Lời kết. */
  OUTRO = "ket",
}
