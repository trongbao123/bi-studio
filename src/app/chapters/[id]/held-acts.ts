import { lifeActOfPercent } from "@/lib/story/life-direction";
import { countBlockWords, type HeldBlock } from "./held-blocks";

/** Đổi tỷ lệ 0-1 sang phần trăm. */
const PERCENT = 100;

/**
 * Số hồi của từng khối theo vị trí tâm của khối trong toàn văn (theo số từ), cùng công thức tâm-phần-trăm với `splitLifeRevisionSegments` nhưng tính trên khối tách theo dòng trống; ranh giới hồi có thể lệch nhẹ so với timeline.
 *
 * @param blocks - Các khối của kịch bản.
 * @returns Số hồi (từ 1) của từng khối, cùng thứ tự với `blocks`.
 */
export function blockActNumbers(blocks: readonly HeldBlock[]): number[] {
  const wordsOf = blocks.map((block) => countBlockWords(block.text));
  const total = wordsOf.reduce((sum, words) => sum + words, 0) || 1;
  const acts: number[] = [];
  let before = 0;

  for (const words of wordsOf) {
    const centerPercent = ((before + words / 2) / total) * PERCENT;
    acts.push(lifeActOfPercent(centerPercent));
    before += words;
  }

  return acts;
}
