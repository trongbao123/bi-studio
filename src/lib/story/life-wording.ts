import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptSource } from "@/lib/prompts/store";
import { LIFE_SPOKEN_WORDS_PER_SECOND } from "./constants/life-opening.constant";

const TIME_JUMP_CUE = /\s*\+\s*['‘“"]Mọi chuyện bắt đầu từ['’”"]/gu;

const HOURS_WITH_WORDS = /(?:khoảng\s+|~\s*)?(?:\d+|một|hai|ba)\s*(?:giờ|tiếng)(?:\s+rưỡi)?\s*\(~?\s*\d{1,3}\.000\s*từ\)/giu;

const WORDS_THEN_HOURS = /khoảng\s+\d{1,3}\.000\s*từ,\s*khoảng\s+\d+\s*(?:giờ|tiếng)/giu;

const LEFTOVER = /Mọi chuyện bắt đầu|\d{2}[. ]?000\s*(?:từ|chữ)|\d{2}\s*(?:nghìn|ngàn)\s*(?:từ|chữ)|(?<!\p{L})(?:\d|một|hai|ba)\s*(?:giờ|tiếng)(?!\p{L})/iu;

const CHECKED_KEYS = [LifePromptKey.OutlinePrompt, LifePromptKey.OpeningEditor, LifePromptKey.DoctorCriteria, LifePromptKey.ElderRewritePrompt];

const CHANNEL_BIBLE_LABEL = "Định hướng kênh";

const SECONDS_PER_MINUTE = 60;

const MINUTE_STEP = 5;

function spokenMinutes(words: number): number {
  const minutes = words / (LIFE_SPOKEN_WORDS_PER_SECOND * SECONDS_PER_MINUTE);

  return Math.round(minutes / MINUTE_STEP) * MINUTE_STEP;
}

function hasLeftover(source: string): boolean {
  const unmatched = source.replace(TIME_JUMP_CUE, "").replace(HOURS_WITH_WORDS, "").replace(WORDS_THEN_HOURS, "");

  return LEFTOVER.test(unmatched);
}

/** Câu chữ lấy từ kho prompt hoặc bộ truyện, đã thay độ dài cũ và cụm mở lùi thời gian; còn sót thì ghi cảnh báo. */
export function currentLifeWording({ source, targetWords }: { source: string; targetWords: number }): string {
  if (hasLeftover(source)) {
    console.warn(`[life-wording] câu chữ cũ trong kho không còn khớp phép thay: "${source.slice(0, 80)}"`);
  }

  const words = targetWords.toLocaleString("vi-VN");
  const minutes = spokenMinutes(targetWords);

  const rewritten = source.replace(TIME_JUMP_CUE, "")
    .replace(HOURS_WITH_WORDS, `khoảng ${minutes} phút (~${words} từ)`)
    .replace(WORDS_THEN_HOURS, `khoảng ${words} từ, khoảng ${minutes} phút`);

  return rewritten;
}

/** Tên các nguồn còn câu chữ cũ mà code không thay được, để hiện cho chủ kênh. */
export function staleLifeWording(channelBibles: readonly string[]): string[] {
  const staleKeys: string[] = CHECKED_KEYS.filter(key => hasLeftover(promptSource(key)));
  const hasStaleBible = channelBibles.some(hasLeftover);

  return hasStaleBible ? [...staleKeys, CHANNEL_BIBLE_LABEL] : staleKeys;
}
