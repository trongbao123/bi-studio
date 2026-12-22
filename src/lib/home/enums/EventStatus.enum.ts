/** Trạng thái một giờ đăng trên lịch. */
export enum EventStatus {
  /** Đã lên YouTube và hẹn giờ. */
  Scheduled = "scheduled",
  /** Đã đăng. */
  Published = "published",
  /** Chưa lên YouTube. */
  Pending = "pending",
}
