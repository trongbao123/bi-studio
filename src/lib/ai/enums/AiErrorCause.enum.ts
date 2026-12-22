/** Nguyên nhân lỗi, theo cách chủ kênh cần xử lý. */
export enum AiErrorCause {
  /** Hết lượt hoặc hết khung giới hạn của gói. */
  Quota = "het-luot",
  /** Mất kết nối tới extension, mạng hoặc dịch vụ. */
  Connection = "mat-ket-noi",
  /** AI trả về nhưng sai định dạng hoặc sai nội dung. */
  Output = "dau-ra-sai",
  /** Chờ quá lâu không có phản hồi. */
  Timeout = "het-gio",
  /** Không phân loại được. */
  Other = "khac",
}
