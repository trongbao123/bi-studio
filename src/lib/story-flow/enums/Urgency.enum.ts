/** Nhóm việc trên Hôm nay và Truyện, xếp từ gấp tới không cần làm gì. */
export enum Urgency {
  /** Đang làm kênh chậm hoặc lỡ giờ đăng. */
  Urgent = "urgent",
  /** Đến lượt chủ kênh, làm lúc rảnh trong ngày. */
  Yours = "yours",
  /** Máy đang tự làm. */
  Machine = "machine",
  /** Đã đăng xong. */
  Done = "done",
}
