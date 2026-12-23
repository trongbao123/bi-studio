import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptSource } from "@/lib/prompts/store";
import { LIFE_WORDS_PER_MINUTE } from "./constants/listen-speed.constant";
import { listenMinutes } from "./listen-minutes";

const TIME_JUMP_CUE = /\s*\+\s*['‘“"]Mọi chuyện bắt đầu từ['’”"]/gu;

const HOURS_WITH_WORDS = /(?:khoảng\s+|~\s*)?(?:\d+|một|hai|ba)\s*(?:giờ|tiếng)(?:\s+rưỡi)?\s*\(~?\s*\d{1,3}\.000\s*từ\)/giu;

const WORDS_THEN_HOURS = /khoảng\s+\d{1,3}\.000\s*từ,\s*khoảng\s+\d+\s*(?:giờ|tiếng)/giu;

const LEFTOVER_KINDS = [
  { kind: "cụm mở quay ngược", pattern: /Mọi chuyện bắt đầu/iu },
  { kind: "độ dài tính bằng từ", pattern: /\d{2}[. ]?000\s*(?:từ|chữ)|\d{2}\s*(?:nghìn|ngàn)\s*(?:từ|chữ)/iu },
  { kind: "độ dài tính bằng giờ", pattern: /(?<!\p{L})(?:\d|một|hai|ba)\s*(?:giờ|tiếng)(?!\p{L})/iu },
];

const CHECKED_KEYS = [LifePromptKey.OutlinePrompt, LifePromptKey.OpeningEditor, LifePromptKey.DoctorCriteria, LifePromptKey.ElderRewritePrompt];

const CHANNEL_BIBLE_LABEL = "Định hướng kênh";

function leftoverKinds(source: string): string[] {
  const unmatched = source.replace(TIME_JUMP_CUE, "").replace(HOURS_WITH_WORDS, "").replace(WORDS_THEN_HOURS, "");
  const found = LEFTOVER_KINDS.filter(({ pattern }) => pattern.test(unmatched));

  return found.map(({ kind }) => kind);
}

function warnLeftover({ label, source }: { label: string; source: string }): void {
  const kinds = leftoverKinds(source);
  if (kinds.length > 0) {
    console.warn(`[life-wording] ${label}: phép thay không khớp (${kinds.join(", ")})`);
  }
}

/** Soi mẫu gốc trong kho (chưa ghép dàn ý hay biến khác), còn câu chữ cũ thì ghi tên khoá và loại. */
export function warnStaleLifePrompt(key: LifePromptKey): void {
  warnLeftover({ label: key, source: promptSource(key) });
}

/** Soi định hướng kênh lưu ở bộ truyện, còn câu chữ cũ thì ghi loại. */
export function warnStaleChannelBible(bible: string): void {
  warnLeftover({ label: CHANNEL_BIBLE_LABEL, source: bible });
}

/** Câu chữ đã thay độ dài cũ và cụm mở lùi thời gian theo mục tiêu của truyện. */
export function currentLifeWording({ source, targetWords }: { source: string; targetWords: number }): string {
  const words = targetWords.toLocaleString("vi-VN");
  const minutes = listenMinutes(targetWords, LIFE_WORDS_PER_MINUTE);

  const rewritten = source.replace(TIME_JUMP_CUE, "")
    .replace(HOURS_WITH_WORDS, `khoảng ${minutes} phút (~${words} từ)`)
    .replace(WORDS_THEN_HOURS, `khoảng ${words} từ, khoảng ${minutes} phút`);

  return rewritten;
}

/** Tên các nguồn còn câu chữ cũ mà code không thay được, để hiện cho chủ kênh. */
export function staleLifeWording(channelBibles: readonly string[]): string[] {
  const staleKeys: string[] = CHECKED_KEYS.filter(key => leftoverKinds(promptSource(key)).length > 0);
  const hasStaleBible = channelBibles.some(bible => leftoverKinds(bible).length > 0);

  return hasStaleBible ? [...staleKeys, CHANNEL_BIBLE_LABEL] : staleKeys;
}
