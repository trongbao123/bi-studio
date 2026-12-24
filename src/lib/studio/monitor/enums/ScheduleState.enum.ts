/** Một video còn kịp giờ hẹn đăng hay không. */
export enum ScheduleState {
  /** Còn hơn 12 giờ. */
  OnTime = "on-time",
  /** Còn từ 6 đến 12 giờ. */
  Watch = "watch",
  /** Còn dưới 6 giờ. */
  Tight = "tight",
  /** Đã qua giờ. */
  Late = "late",
  /** Chưa có giờ đăng. */
  Unscheduled = "unscheduled",
}
