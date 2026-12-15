import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { LIFE_OPENING_NEWS_PHRASES } from "./life-opening-diction";
import { normalizeText } from "./life-teaser-text";
import { promptList } from "@/lib/prompts/store";

/** Động từ/cụm xung đột tiếng Việt (chữ thường, NFC): thoại hoặc từ trong danh sách này ở 300 ký tự đầu video là có xung đột (C1, C2). */
export function lifeConflictTerms(): readonly string[] {
  return promptList(LifePromptKey.TeaserConflictTerms);
}

/** Từ báo một biến cố/bước ngoặt (chữ thường, NFC): cùng LIFE_CONFLICT_TERMS tạo thành "có biến cố" ở đoạn đầu thân (C2). */
export function lifeTurnTerms(): readonly string[] {
  return promptList(LifePromptKey.TeaserTurnTerms);
}

/** Cụm chỉ mốc thời gian của câu nối (C3) — phải là CỤM, không phải từ đơn đa nghĩa như "hồi", "sáng", "ngày", "năm". */
export function lifeBridgeTimeTerms(): readonly string[] {
  return promptList(LifePromptKey.BridgeTimeTerms);
}

/** Cụm nhân quả/dẫn ngược về đầu truyện trong câu nối (C3). */
export function lifeBridgeCauseTerms(): readonly string[] {
  return promptList(LifePromptKey.BridgeCauseTerms);
}

/** Từ nối/hư từ bỏ qua khi tìm từ chung giữa câu nối và đầu thân. */
export function bridgeStopWords(): ReadonlySet<string> {
  return new Set(promptList(LifePromptKey.BridgeStopWords));
}

/** Mọi từ báo biến cố ở đoạn đầu thân (C2): xung đột và bước ngoặt. */
export function eventTerms(): readonly string[] {
  const banned: ReadonlySet<string> = new Set(LIFE_OPENING_NEWS_PHRASES);
  const terms = [...lifeConflictTerms(), ...lifeTurnTerms()];
  const eventEvidence = terms.filter(term => !banned.has(normalizeText(term)));

  return eventEvidence;
}

/** Mọi từ chấp nhận làm mốc của câu nối (C3): thời gian và nhân quả. */
export function bridgeAnchorTerms(): readonly string[] {
  return [...lifeBridgeTimeTerms(), ...lifeBridgeCauseTerms()];
}
