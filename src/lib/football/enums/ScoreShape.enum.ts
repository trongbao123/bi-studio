/** Dạng câu nêu tỉ số, quyết định số nào thuộc đội nào. */
export enum ScoreShape {
  /** Đội đứng trước thắng. */
  WIN = "win",
  /** Đội đứng trước thua. */
  LOSE = "lose",
  /** Hai đội hòa. */
  DRAW = "draw",
  /** Dòng tỉ số `A 1-0 B`, đội nhà đứng trước. */
  LINE = "line",
}
