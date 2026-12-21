import { HISTORY_CHANNEL_KEY, HISTORY_CHAPTER_WORDS, LIFE_CHAPTER_WORDS } from "./constants/default-words.constant";

/**
 * Số từ mỗi chương mặc định theo kênh; kênh lạ dùng mức chuyện đời.
 * @param channel - khoá kênh
 * @returns số từ
 */
export function defaultTargetWords(channel: string): number {
  return channel === HISTORY_CHANNEL_KEY ? HISTORY_CHAPTER_WORDS : LIFE_CHAPTER_WORDS;
}
