import type { WebTextStep } from "./web-text.types";

/** Phát lại tới bước chưa có câu trả lời: tín hiệu chờ, không phải lỗi sinh metadata. */
export class WebTextPendingError extends Error {
  /** Bước đang chờ. */
  readonly step: WebTextStep;

  /**
   * @param step - bước đang chờ
   */
  constructor(step: WebTextStep) {
    super("Đang chờ browser trả lời.");
    this.step = step;
  }
}
