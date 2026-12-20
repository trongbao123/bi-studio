import { lifeIsFinalPart } from "./life";

/** Tiến độ truyện đang viết theo hồi trên web. */
export interface WebPartProgress {
  /** Số từ đã gom được. */
  words: number;
  /** Số lượt web đã trả lời. */
  parts: number;
  /** Độ dài mục tiêu của truyện. */
  target: number;
  /** Lượt vừa trả lời là lượt được dặn viết hồi kết. */
  finalRequested: boolean;
  /** Trần số lượt, phòng web cứ viết hụt mãi. */
  maxParts: number;
}

/** Bước kế tiếp sau một lượt web trả lời. */
export interface WebPartPlan {
  /** true = truyện xong, lưu và dựng. */
  done: boolean;
  /** Lượt sau là hồi kết (chỉ có nghĩa khi chưa xong). */
  finalPart: boolean;
}

/**
 * Quyết định viết tiếp hay dừng: xong khi vừa nhận hồi kết hoặc chạm trần lượt; gần mục tiêu thì dặn viết hồi kết.
 * @param progress - tiến độ hiện tại
 * @returns bước kế tiếp
 */
export function planNextWebPart(progress: WebPartProgress): WebPartPlan {
  const outOfParts = progress.parts >= progress.maxParts;
  const finished = progress.finalRequested || outOfParts;
  if (finished) {
    return { done: true, finalPart: false };
  }

  const finalPart = lifeIsFinalPart(progress.words, progress.target);

  return { done: false, finalPart };
}
