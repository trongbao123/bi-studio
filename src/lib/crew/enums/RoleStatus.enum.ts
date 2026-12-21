/** Trạng thái hiện tại của một vai trên lưới Đội AI. */
export enum RoleStatus {
  /** Đang có việc chạy. */
  Working = "working",
  /** Không có việc chạy, lượt gần nhất ổn. */
  Idle = "idle",
  /** Lượt gần nhất lỗi hoặc bị trả về. */
  Error = "error",
  /** Nguồn AI chính hết lượt/khung giới hạn. */
  Limited = "limited",
  /** Vai tuỳ chọn đang tắt. */
  Off = "off",
}
