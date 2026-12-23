/** Biến `{{ten}}` trong prompt bóng đá. */
export enum FootballPromptVar {
  /** Khung phát. */
  Edition = "edition",
  /** Ngày bản tin. */
  Date = "date",
  /** Khối dữ liệu báo cho biên tập. */
  Stories = "stories",
  /** Lỗi lượt trước cần sửa. */
  Feedback = "feedback",
  /** Trọng tâm bản sáng hoặc tối. */
  Emphasis = "emphasis",
  /** Sàn số từ. */
  MinWords = "minWords",
  /** Trần số từ. */
  MaxWords = "maxWords",
  /** Thứ tự phát và phân loại từng tin. */
  Rundown = "rundown",
  /** Khối dữ liệu báo của các tin được chọn. */
  Sources = "sources",
  /** Kết quả FPL. */
  Results = "results",
  /** Lịch FPL. */
  Fixtures = "fixtures",
  /** Hồ sơ đối chiếu của lượt soát. */
  Dossier = "dossier",
  /** Kịch bản cần soát. */
  Script = "script",
  /** Đoạn đang phải viết lại. */
  Current = "current",
}
