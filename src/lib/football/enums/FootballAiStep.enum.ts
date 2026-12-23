/** Khâu gọi AI của một bản tin, mỗi khâu một trần lượt; khâu tự gọi AI mang giá trị là mã việc trong `AI_JOBS`. */
export enum FootballAiStep {
  /** Chọn và phân loại tin. */
  EDITORIAL = "producer",
  /** Viết kịch bản. */
  WRITER = "writer",
  /** Soát sự thật; mã việc do `fact-check.ts` tự khai. */
  REVIEW = "soat",
}
