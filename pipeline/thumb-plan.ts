// Phần thuần của "3 thumbnail mỗi tập": id phương án, tên file, chọn phương án điểm vidIQ cao nhất.

import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

export const THUMB_IDS = ["a", "b", "c"] as const;
export type ThumbId = (typeof THUMB_IDS)[number];
export type ThumbScores = Partial<Record<ThumbId, number | null>>;

/** Phương án mặc định khi không chấm được: (a) nhân vật chính đánh nhau với phản diện của tập (chủ kênh chọn 15/11/2026). */
export const DEFAULT_THUMB: ThumbId = "a";

/** Tên tệp ảnh đại diện đã chọn để xuất bản. */
export const PRIMARY_THUMB_FILE = "thumbnail.jpg";

export const thumbFile = (id: ThumbId) => `thumb-${id}.jpg`;

/** Bước seed giữa các phương án thumbnail của một video. */
export const THUMB_SEED_STEP = 101;

/** Seed của phương án thumbnail thứ `index` (từ 0) kể từ seed gốc của lượt vẽ. */
export const thumbSeed = (base: number, index: number): number => base + index * THUMB_SEED_STEP;

/** Chỗ đặt chữ: ảnh đối đầu 2 nhân vật thì chữ chạy ngang dải dưới (không che ai), ảnh 1 nhân vật thì chữ đứng nửa phải. */
export const THUMB_LAYOUT: Record<ThumbId, "right" | "bottom"> = { a: "bottom", b: "right", c: "right" };

/** Gợi ý khung hình riêng của từng phương án, nối sau prompt AI viết. */
export function thumbStyles(): Record<ThumbId, string> {
  const styles = {
    a: promptText(PipelinePromptKey.ImageThumbStyleA),
    b: promptText(PipelinePromptKey.ImageThumbStyleB),
    c: promptText(PipelinePromptKey.ImageThumbStyleC),
  };

  return styles;
}

/**
 * Phương án có điểm cao nhất; hoà thì lấy phương án đứng trước (a trước). Không có điểm nào hợp lệ → (a).
 * Chỉ xét phương án có trong `available` (ảnh vẽ lỗi thì không chọn).
 */
export function pickBestThumb(scores: ThumbScores, available: readonly ThumbId[] = THUMB_IDS): ThumbId {
  let best: ThumbId | null = null;
  for (const id of THUMB_IDS) {
    const score = scores[id];
    if (!available.includes(id) || score == null || !Number.isFinite(score)) continue;
    if (best === null || score > (scores[best] as number)) best = id;
  }
  return best ?? DEFAULT_THUMB;
}
