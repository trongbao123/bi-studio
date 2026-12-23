import type { ScoreShape } from "../enums/ScoreShape.enum";

/** Một mẫu câu nêu tỉ số trên câu đã thay tên đội bằng `§n`. */
export interface ScorePattern {
  /** Cách chia hai con số cho hai đội. */
  shape: ScoreShape;
  /** Biểu thức có nhóm `b`, `left`, `right` và có thể có `a`. */
  source: string;
}
