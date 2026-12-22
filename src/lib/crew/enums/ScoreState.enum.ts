/** Điểm 7 ngày của một vai so với ngưỡng đạt. */
export enum ScoreState {
  /** Đạt hoặc vượt ngưỡng. */
  Pass = "pass",
  /** Dưới ngưỡng. */
  Below = "below",
  /** Vai không có điểm hoặc không có ngưỡng. */
  None = "none",
}
