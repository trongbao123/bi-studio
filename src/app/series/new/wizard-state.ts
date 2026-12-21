import { HISTORY_CHANNEL_KEY } from "@/lib/story/constants/default-words.constant";
import { defaultTargetWords } from "@/lib/story/default-words";
import { HISTORY_GENRE_NAME, HISTORY_WORDS_PER_MINUTE, LIFE_WORDS_PER_MINUTE } from "@/lib/story/constants/listen-speed.constant";
import { listenMinutes } from "@/lib/story/listen-minutes";
import { DEFAULT_GENRE, MIN_IDEA_LENGTH } from "./wizard.constant";

/** Số từ và thể loại mặc định của một kênh. */
export interface WizardDefaults {
  /** Số từ mỗi chương. */
  words: number;
  /** Thể loại. */
  genre: string;
}

/**
 * Mặc định của form theo kênh: số từ và thể loại đi cùng kênh.
 * @param channel - khoá kênh
 * @returns số từ và thể loại
 */
export function wizardDefaults(channel: string): WizardDefaults {
  const genre = channel === HISTORY_CHANNEL_KEY ? HISTORY_GENRE_NAME : DEFAULT_GENRE;

  return { words: defaultTargetWords(channel), genre };
}

/**
 * Nút Tiếp tục có bấm được không; chỉ bước đầu đòi ý tưởng đủ dài.
 * @param step - bước hiện tại, tính từ 0
 * @param idea - ý tưởng đã gõ
 * @returns true khi được tiếp tục
 */
export function canContinue(step: number, idea: string): boolean {
  return step > 0 || idea.trim().length >= MIN_IDEA_LENGTH;
}

/**
 * Số phút nghe ước tính của một chương, cùng cách tính với prompt viết truyện của từng kênh.
 * @param words - số từ
 * @param channel - khoá kênh
 * @returns số phút, làm tròn 5
 */
export function estimatedMinutes(words: number, channel: string): number {
  const wordsPerMinute = channel === HISTORY_CHANNEL_KEY ? HISTORY_WORDS_PER_MINUTE : LIFE_WORDS_PER_MINUTE;

  return listenMinutes(words, wordsPerMinute);
}
