import { createHash } from "node:crypto";
import { sentences } from "@/../pipeline/text";
import type { LifeDirection } from "./life-director";

/** Bản kịch bản Đạo diễn lưu kèm đúng chuỗi truyện nó đã đọc — đổi câu mở thì ánh xạ lại số câu thay vì gọi lại Opus. */
export type CachedDirection = { story: string; direction: LifeDirection };

/** Dưới tỉ lệ này (số câu mới khớp nguyên văn câu cũ) coi như truyện đã khác thật → để AI đạo diễn lại. */
export const MIN_MATCHED_RATIO = 0.8;

/** Khoá cache theo truyện (không kèm câu mở): `life-director-<storyhash>.json`; `tag` là nhãn nội dung truyện (vd "-b3feed9d"). */
export const directorCacheName = (tag: string) => `life-director-v2${tag}.json`;

/** Tiền tố khoá cũ `life-director<tag>-hook-<hash>.json` — dùng tìm bản đã có trong DB/đĩa khi câu mở đổi. */
export const legacyDirectorPrefix = (tag: string) => `life-director${tag}-hook-`;

/** Băm 12 ký tự đầu của chuỗi truyện đã đọc — đúng cách render.ts đặt hậu tố `-hook-` cho khoá cũ. */
export const hookHash = (story: string) => createHash("sha1").update(story).digest("hex").slice(0, 12);

/** Lấy hậu tố hook (12 hex) từ tên file/khoá cũ; null nếu không đúng dạng. */
export function legacyHookHash(name: string, tag: string): string | null {
  const prefix = legacyDirectorPrefix(tag);
  const at = name.lastIndexOf(prefix);
  if (at < 0) return null;
  const match = /^([0-9a-f]{12})\.json$/.exec(name.slice(at + prefix.length));
  return match ? match[1] : null;
}

/** Chuỗi truyện nào trong `variants` đã sinh ra hậu tố hook `hash` (khoá cũ) — null nếu không biến thể nào khớp. */
export function storyForHookHash(variants: string[], hash: string): string | null {
  return variants.find((story) => hookHash(story) === hash) ?? null;
}

/** Với mỗi câu của `next`, chỉ số câu khớp nguyên văn trong `prev` (LCS theo câu, giữ thứ tự), hoặc -1. */
function alignSentences(prev: string[], next: string[]): number[] {
  const width = next.length + 1;
  const table = new Uint16Array((prev.length + 1) * width);
  for (let i = prev.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      table[i * width + j] = prev[i] === next[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const out = Array<number>(next.length).fill(-1);
  let i = 0;
  let j = 0;
  while (i < prev.length && j < next.length) {
    if (prev[i] === next[j]) out[j++] = i++;
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++;
    else j++;
  }
  return out;
}

/**
 * Chuyển kịch bản cảnh đã có từ chuỗi truyện cũ sang chuỗi mới (chỉ khác câu mở, nên chỉ lệch vài câu) KHÔNG gọi AI:
 * câu mới khớp nguyên văn câu cũ giữ cảnh cũ; câu lạ (câu mở, mảnh còn lại sau khi rút câu mở) nhập vào cảnh của câu khớp
 * liền trước (đầu truyện thì vào cảnh của câu khớp đầu tiên) → cảnh luôn liên tục, đúng thứ tự, phủ kín. Cảnh mất hết câu bị bỏ.
 * Trả null khi khớp dưới `MIN_MATCHED_RATIO` hoặc kịch bản cũ rỗng.
 */
export function remapDirection(direction: LifeDirection, previousStory: string, nextStory: string): LifeDirection | null {
  const prev = sentences(previousStory);
  const next = sentences(nextStory);
  if (!next.length || !direction.scenes.length) return null;
  const sceneOfPrev = (index: number) => {
    const found = direction.scenes.findIndex((scene) => index >= scene.from && index <= scene.to);
    if (found >= 0) return found;
    const before = direction.scenes.findLastIndex((scene) => scene.from <= index);
    return Math.max(0, before);
  };
  const aligned = alignSentences(prev, next);
  const matched = aligned.filter((index) => index >= 0).length;
  if (matched / next.length < MIN_MATCHED_RATIO) return null;
  const firstMatched = aligned.find((index) => index >= 0)!;
  let scene = sceneOfPrev(firstMatched);
  const sceneOfNext = aligned.map((index) => {
    if (index >= 0) scene = sceneOfPrev(index);
    return scene;
  });
  const scenes: LifeDirection["scenes"] = [];
  let runStart = 0;
  for (let i = 1; i <= next.length; i++) {
    if (i < next.length && sceneOfNext[i] === sceneOfNext[runStart]) continue;
    scenes.push({ ...direction.scenes[sceneOfNext[runStart]], from: runStart, to: i - 1 });
    runStart = i;
  }
  return { ...direction, scenes };
}

/** Bản kịch bản dùng được cho `story` hiện tại từ bản đã lưu: cùng chuỗi → dùng nguyên; khác → ánh xạ (null nếu không ánh xạ nổi). */
export function directionForStory(cached: CachedDirection, story: string): LifeDirection | null {
  return cached.story === story ? cached.direction : remapDirection(cached.direction, cached.story, story);
}
