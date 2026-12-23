import type { KitPattern } from "../enums/KitPattern.enum";

/** Áo nhận diện của một đội theo mã của `teams.ts`; không logo, không nhà tài trợ. */
export interface TeamKit {
  /** Tên hiện dưới áo. */
  name: string;
  /** Màu chính. */
  primary: string;
  /** Màu phụ. */
  secondary: string;
  /** Kiểu áo. */
  pattern: KitPattern;
}
