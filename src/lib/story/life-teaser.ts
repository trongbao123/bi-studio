import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { bridgeAnchorTerms, bridgeStopWords, eventTerms, lifeBridgeCauseTerms, lifeConflictTerms } from "./life-teaser-lexicon";
import { UNICODE_FORM, type LifePromise } from "./life-promise";
import { openingDictionIssues } from "./life-opening-diction";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { isRivalOpeningStyle, LIFE_RIVAL_OPENING_CHARS, rivalOpeningEvidenceIssues } from "./life-rival-opening";

import { containsTerm, normalizedWords, normalizeText, normalizeSpokenQuantities, sentencesOf, termHits, wordNgrams } from "./life-teaser-text";
import {
  usesSourceDialogue, hasSourceClock, LIFE_OPENING_LISTENING_CHARS, LIFE_READING_CHARS_PER_SECOND,
  audibleBodyOpening, conflictPhrases, promisedConflictIssues, REPEATED_PHRASE_WORDS, repeatedOpeningMentionIssues,
} from "./life-opening-style";

export { normalizeText, wordNgrams } from "./life-teaser-text";
export { LIFE_READING_CHARS_PER_SECOND } from "./life-opening-style";
export { lifeBridgeCauseTerms, lifeBridgeTimeTerms, lifeConflictTerms, lifeTurnTerms } from "./life-teaser-lexicon";

/** Thời lượng tối đa của trailer và câu chuyển sang thân truyện. */
export const LIFE_LEAD_MAX_SECONDS = 70;

/** Teaser + câu nối tối đa (ký tự) để đọc ≤ LIFE_LEAD_MAX_SECONDS. */
export const LIFE_LEAD_MAX_CHARS = LIFE_LEAD_MAX_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Khoảng thời lượng của riêng lời dẫn, tính theo tốc độ đọc của kênh. */
const TRAILER_MIN_SECONDS = 40;
/** Giới hạn trên của lời dẫn trước câu chuyển. */
const TRAILER_MAX_SECONDS = 60;

/** Độ dài tối thiểu của trailer trước câu chuyển. */
export const LIFE_TRAILER_MIN_CHARS = TRAILER_MIN_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Độ dài tối đa của trailer trước câu chuyển. */
export const LIFE_TRAILER_MAX_CHARS = TRAILER_MAX_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Một câu giới thiệu ngắn có thể chỉ gồm tên nhân vật và lời mời nghe. */
export const LIFE_TRAILER_BRIDGE_MIN_CHARS = 12;

/** Phần thời gian còn lại cho câu chuyển khi trailer chạm trần. */
export const LIFE_TRAILER_BRIDGE_MAX_CHARS = LIFE_LEAD_MAX_CHARS - LIFE_TRAILER_MAX_CHARS;

/** Độ dài tối thiểu (ký tự) của câu nối (C3). */
export const LIFE_BRIDGE_MIN_CHARS = 40;

/** Độ dài tối thiểu (ký tự) của teaser — ~220 ký tự đọc chừng 15–16 giây. */
export const LIFE_TEASER_MIN_CHARS = 220;

/** Độ dài tối đa của đoạn trích đời cũ, dùng riêng khi đọc lại chương. */
export const LIFE_TEASER_MAX_CHARS = 350;

/** Số ký tự đầu video (tức teaser) phải có thoại hoặc xung đột (C1). */
export const LIFE_HOOK_CHARS = 300;

/** Số ký tự đầu của THÂN truyện phải có biến cố (C2). */
export const LIFE_SECOND_EVENT_CHARS = 1300;

/** Số câu có từ biến cố tối thiểu trong đoạn đầu thân (C2). */
export const LIFE_SECOND_EVENT_MIN_HITS = 1;

/** Số lượt thoại tối thiểu trong đoạn đầu thân để coi là cảnh đối đầu đang diễn ra dù không có từ khoá xung đột (C2). */
export const LIFE_SECOND_EVENT_MIN_DIALOGUE_LINES = 4;

/** Độ dài tối đa (ký tự) của câu nối (C3). */
export const LIFE_BRIDGE_MAX_CHARS = 170;

/** Độ dài cụm từ (số từ liên tiếp) dùng để đo teaser có trong thân (C4). */
export const LIFE_TEASER_SHINGLE = 3;

/** Tỉ lệ cụm từ của teaser phải có trong thân (C4). */
export const LIFE_TEASER_MIN_CONTAINMENT = 0.9;

/** Vị trí khớp đầu tiên của teaser trong thân tối thiểu, theo tỉ lệ độ dài thân (C4) — teaser là cao trào ở nửa sau, không phải đoạn mở đầu. */
export const LIFE_TEASER_MIN_POSITION = 0.25;

/** Số từ của cửa sổ dò vị trí teaser trong thân. */
const POSITION_WINDOW_WORDS = 6;

/** Bước (số từ) giữa hai cửa sổ dò vị trí liên tiếp. */
const POSITION_STEP_WORDS = 3;

/** Hệ số đổi tỉ lệ 0–1 sang phần trăm. */
const PERCENT = 100;

/** Từ khoá ngôi kể trong dòng "Người kể" của dàn ý. */
const NARRATOR_LINE = /^[\s\-•*]*người kể\s*:(.*)$/im;

/** Dấu hiệu ngôi thứ ba trong dòng "Người kể" (xét trước ngôi thứ nhất vì có thể ghi "không xưng tôi"). */
const THIRD_PERSON_HINT = /ngôi\s*(?:thứ\s*)?(?:ba|3)\b/u;

/** Dấu hiệu ngôi thứ nhất trong dòng "Người kể". */
const FIRST_PERSON_HINT = /xưng\s+tôi|ngôi\s*(?:thứ\s*)?(?:nhất|1|một)\b|\btôi\b/u;

/** Đoạn thoại: trong ngoặc kép hoặc dòng mở bằng gạch thoại. */
const DIALOGUE_PATTERN = /[“"][^”"\n]{2,}[”"]|(?:^|\n)\s*[–—-]\s*\S/u;

/** Mọi lượt thoại: trong ngoặc kép hoặc dòng mở bằng gạch thoại. */
const DIALOGUE_LINES_PATTERN = /[“"][^”"\n]{2,}[”"]|(?:^|\n)\s*[–—-]\s*\S/gu;

/** Ngăn cách các đoạn văn (một hoặc nhiều dòng trống). */
const PARAGRAPH_BREAK = /\n{2,}/;

/** Marker vô hình (U+2063) đứng đầu đoạn teaser — ranh giới bền, không phụ thuộc teaser còn nằm trong thân hay không. */
export const LIFE_TEASER_MARK = "\u2063";

/** Marker vô hình (U+2064) đứng đầu đoạn câu nối. */
export const LIFE_BRIDGE_MARK = "\u2064";

/** Mọi marker teaser/nối. */
const LIFE_MARKERS = /[\u2063\u2064]/g;

/** Ngăn cách giữa teaser, câu nối và thân khi ghép. */
const PARAGRAPH_JOINER = "\n\n";

/** Từ chỉ ngôi "tôi". */
const FIRST_PERSON_WORD = "tôi";

/** Số từ ngắn nhất (ký tự) tính là từ nội dung khi so câu nối với đầu thân. */
const BRIDGE_CONTENT_WORD_CHARS = 3;

/** Ba phần đầu của content khi tách: teaser, câu nối, thân. */
export type LifeTeaserParts = {
  /** Đoạn teaser; null khi content không có teaser. */
  teaser: string | null;
  /** Câu nối từ teaser về đầu truyện; null khi không có. */
  bridge: string | null;
  /** Thân truyện (toàn bộ content nếu không có teaser). */
  body: string;
};

/** Đầu vào kiểm tra teaser trên content đã ghép. */
export type LifeTeaserCheckInput = {
  /** Content đã ghép `teaser + câu nối + thân`. */
  content: string;
  /** Thân trước lượt đọc lại, nguồn kiểm chứng độc lập với lời đã sửa. */
  sourceBody?: string;
  /** Tên nhân vật do bước viết trailer đọc từ thân truyện. */
  protagonist?: string;
  /** Lời hứa từ bản ghi chương đang chấm. */
  promise?: Pick<LifePromise, "title" | "scene">;
  /** Tên kênh phát để kiểm câu chào. */
  channelName?: string;
  /** Dữ liệu cũ có thể chưa lưu kiểu mở. */
  openingStyle?: OpeningStyle | null;
};

/** Ngôi kể từ dòng "Người kể" của dàn ý: true = ngôi "tôi", false = ngôi thứ ba, null = dàn ý không nói rõ. */
export function lifeNarratorFirstPerson(outline: string): boolean | null {
  const narratorLine = outline.normalize(UNICODE_FORM).match(NARRATOR_LINE)?.[1]?.toLowerCase();
  if (!narratorLine) {
    return null;
  }

  if (THIRD_PERSON_HINT.test(narratorLine)) {
    return false;
  }

  const isFirstPerson = FIRST_PERSON_HINT.test(narratorLine);

  return isFirstPerson ? true : null;
}

/** C1 — `LIFE_HOOK_CHARS` ký tự đầu video có thoại hoặc từ xung đột; rỗng = đạt. */
export function hookIssues(head: string): string[] {
  const opening = head.slice(0, LIFE_HOOK_CHARS);
  const hasDialogue = DIALOGUE_PATTERN.test(opening);
  const hasConflict = termHits(opening, lifeConflictTerms()) > 0;
  if (hasDialogue || hasConflict) {
    return [];
  }

  const missing = promptText(LifePromptKey.TeaserIssueHook, { chars: String(LIFE_HOOK_CHARS) });

  return [missing];
}

/** C2 — trong `LIFE_SECOND_EVENT_CHARS` ký tự đầu thân có ít nhất `LIFE_SECOND_EVENT_MIN_HITS` câu mang biến cố; rỗng = đạt. */
export function bodyEventIssues(body: string): string[] {
  const opening = body.slice(0, LIFE_SECOND_EVENT_CHARS);
  const terms = eventTerms();
  const eventSentences = sentencesOf(opening).filter((sentence) => termHits(sentence, terms) > 0);
  const dialogueLines = opening.match(DIALOGUE_LINES_PATTERN)?.length ?? 0;
  const hasEvent = eventSentences.length >= LIFE_SECOND_EVENT_MIN_HITS;
  const hasExchange = dialogueLines >= LIFE_SECOND_EVENT_MIN_DIALOGUE_LINES;
  if (hasEvent || hasExchange) {
    return [];
  }

  const missing = promptText(LifePromptKey.TeaserIssueBodyEvent, { chars: String(LIFE_SECOND_EVENT_CHARS) });

  return [missing];
}

/** Lỗi lệch ngôi giữa câu nối và ngôi kể của dàn ý; rỗng = khớp hoặc chưa rõ ngôi. */
function narratorMismatchIssues(bridge: string, narratorFirstPerson: boolean | null): string[] {
  const saysFirstPerson = containsTerm(normalizeText(bridge), FIRST_PERSON_WORD);
  const isMismatch = narratorFirstPerson !== null && narratorFirstPerson !== saysFirstPerson;
  if (!isMismatch) {
    return [];
  }

  const issueKey = narratorFirstPerson ? LifePromptKey.TeaserIssueMissingFirstPerson : LifePromptKey.TeaserIssueStrayFirstPerson;
  const issue = promptText(issueKey);

  return [issue];
}

/** Có từ nội dung chung giữa câu nối và đầu thân (nhân vật/địa điểm/mốc) không. */
function sharesContentWord(bridge: string, bodyOpening: string): boolean {
  const stopWords = bridgeStopWords();
  const isContent = (word: string) => word.length >= BRIDGE_CONTENT_WORD_CHARS && !stopWords.has(word);
  const openingContent = normalizedWords(bodyOpening).filter(isContent);
  const bridgeContent = normalizedWords(bridge).filter(isContent);
  const openingWords = new Set(openingContent);
  const isShared = bridgeContent.some((word) => openingWords.has(word));

  return isShared;
}

/** Câu nối có dẫn ngược rõ (để hiểu, kể lại, bắt đầu từ…) — đủ để quay về đầu truyện dù không chung từ. */
function hasBackReference(bridge: string): boolean {
  return termHits(bridge, lifeBridgeCauseTerms()) > 0;
}

/**
 * C3 — câu nối: độ dài, có mốc thời gian (cụm) hoặc nhân quả, không thoại, đúng ngôi kể; có `bodyOpening` (~300 ký tự đầu thân) thì còn phải quay về
 * đầu truyện: dẫn ngược rõ hoặc chung từ nội dung với đầu thân. Rỗng = đạt.
 */
export function bridgeIssues(bridge: string, narratorFirstPerson: boolean | null = null, bodyOpening: string | null = null): string[] {
  const text = bridge.trim();
  const issues: string[] = [];
  const isOutOfRange = text.length < LIFE_BRIDGE_MIN_CHARS || text.length > LIFE_BRIDGE_MAX_CHARS;
  if (isOutOfRange) {
    issues.push(promptText(LifePromptKey.TeaserIssueBridgeLength, { length: String(text.length), min: String(LIFE_BRIDGE_MIN_CHARS), max: String(LIFE_BRIDGE_MAX_CHARS) }));
  }
  const hasAnchor = termHits(text, bridgeAnchorTerms()) > 0;
  if (!hasAnchor) {
    issues.push(promptText(LifePromptKey.TeaserIssueBridgeAnchor));
  }
  const returnsToStart = bodyOpening === null || hasBackReference(text) || sharesContentWord(text, bodyOpening);
  if (hasAnchor && !returnsToStart) {
    issues.push(promptText(LifePromptKey.TeaserIssueBridgeReturn));
  }
  if (DIALOGUE_PATTERN.test(text)) {
    issues.push(promptText(LifePromptKey.TeaserIssueBridgeDialogue));
  }
  issues.push(...narratorMismatchIssues(text, narratorFirstPerson));

  return issues;
}

/** Vị trí (0–1) của teaser trong thân: lần khớp đầu tiên của một cửa sổ từ liên tiếp; null nếu không định vị được. */
function teaserPosition(teaser: string, body: string): number | null {
  const normalizedBody = ` ${normalizeText(body)} `;
  const teaserWords = normalizedWords(teaser);
  const windowStarts = Array.from({ length: Math.ceil(teaserWords.length / POSITION_STEP_WORDS) }, (_, step) => step * POSITION_STEP_WORDS);
  const foundAt = windowStarts
    .map((start) => normalizedBody.indexOf(` ${teaserWords.slice(start, start + POSITION_WINDOW_WORDS).join(" ")} `))
    .find((index) => index >= 0);
  if (foundAt === undefined) {
    return null;
  }

  const position = foundAt / normalizedBody.length;

  return position;
}

/** Tỉ lệ cụm từ của teaser có trong thân (0–1); teaser quá ngắn để tạo cụm thì 0. */
function teaserContainment(teaser: string, body: string): number {
  const teaserGrams = wordNgrams(teaser, LIFE_TEASER_SHINGLE);
  if (!teaserGrams.size) {
    return 0;
  }

  const bodyGrams = wordNgrams(body, LIFE_TEASER_SHINGLE);
  const shared = [...teaserGrams].filter((gram) => bodyGrams.has(gram));
  const containment = shared.length / teaserGrams.size;

  return containment;
}

/** Lỗi teaser "có thật trong thân": đủ tỉ lệ cụm từ khớp và nằm ở nửa sau (không phải đoạn mở đầu); rỗng = đạt. */
function teaserPresenceIssues(teaser: string, body: string): string[] {
  const containment = teaserContainment(teaser, body);
  if (containment < LIFE_TEASER_MIN_CONTAINMENT) {
    const percent = Math.round(containment * PERCENT);
    const required = LIFE_TEASER_MIN_CONTAINMENT * PERCENT;

    return [promptText(LifePromptKey.TeaserIssueAbsent, { percent: String(percent), required: String(required) })];
  }

  const position = teaserPosition(teaser, body);
  const isTooEarly = position === null || position < LIFE_TEASER_MIN_POSITION;
  if (isTooEarly) {
    const percent = Math.round((position ?? 0) * PERCENT);
    const required = LIFE_TEASER_MIN_POSITION * PERCENT;

    return [promptText(LifePromptKey.TeaserIssueTooEarly, { percent: String(percent), required: String(required) })];
  }

  return [];
}

/** Ghép `teaser`, `câu nối` và `thân` thành content (mỗi phần một đoạn, ngăn bằng dòng trống). */
export function assembleLifeTeaser(teaser: string, bridge: string, body: string): string {
  const parts = [`${LIFE_TEASER_MARK}${teaser.trim()}`, `${LIFE_BRIDGE_MARK}${bridge.trim()}`, body.trim()];
  const content = parts.join(PARAGRAPH_JOINER);

  return content;
}

/** Đoạn đầu của văn bản và phần còn lại sau dòng trống đầu tiên. */
type ParagraphSplit = {
  /** Đoạn đầu (đã bỏ khoảng trắng hai đầu). */
  head: string;
  /** Phần còn lại sau dòng trống; rỗng nếu không có. */
  tail: string;
};

/** Tách đoạn đầu khỏi phần còn lại tại dòng trống đầu tiên; không có dòng trống thì toàn bộ là đoạn đầu. */
function takeParagraph(text: string): ParagraphSplit {
  const breakMatch = PARAGRAPH_BREAK.exec(text);
  if (!breakMatch) {
    return { head: text.trim(), tail: "" };
  }

  const tailStart = breakMatch.index + breakMatch[0].length;

  const head = text.slice(0, breakMatch.index).trim();
  const tail = text.slice(tailStart);

  return { head, tail };
}

/** Hai đoạn đầu của content (đã bỏ marker) và phần còn lại. */
type LeadParts = {
  /** Đoạn 1 — ứng viên teaser. */
  first: string;
  /** Đoạn 2 — ứng viên câu nối. */
  second: string;
  /** Phần còn lại — ứng viên thân. */
  rest: string;
  /** Hai đoạn đầu mang marker teaser/nối do bước teaser ghép. */
  isMarked: boolean;
};

/** Bỏ marker teaser/nối khỏi văn bản (TTS, phụ đề, so khớp không thấy marker). */
export function stripLifeMarkers(text: string): string {
  return text.replace(LIFE_MARKERS, "");
}

/** Hai đoạn đầu và phần còn lại của content. */
function leadParts(content: string): LeadParts {
  const firstPart = takeParagraph(content);
  const secondPart = takeParagraph(firstPart.tail);
  const isMarked = firstPart.head.startsWith(LIFE_TEASER_MARK) && secondPart.head.startsWith(LIFE_BRIDGE_MARK);

  return { first: stripLifeMarkers(firstPart.head), second: stripLifeMarkers(secondPart.head), rest: secondPart.tail.trim(), isMarked };
}

/** Độ dài đoạn có nằm trong khoảng của teaser. */
function isTeaserLength(text: string): boolean {
  const isLongEnough = text.length >= LIFE_TEASER_MIN_CHARS;

  return isLongEnough && text.length <= LIFE_TEASER_MAX_CHARS;
}

/** Dữ liệu trước trailer được nhận diện bằng độ dài, câu nối cũ và đoạn trích từ chính thân truyện. */
export function isLegacyLifeLead(parts: LifeTeaserParts): boolean {
  const teaser = parts.teaser ?? "";
  const legacyLength = isTeaserLength(teaser);
  if (!legacyLength || !parts.bridge) {
    return false;
  }

  const validBridge = bridgeIssues(parts.bridge).length === 0;

  return validBridge && teaserPresenceIssues(teaser, parts.body).length === 0;
}

/**
 * Tách teaser + câu nối khỏi content. Hai đoạn đầu mang marker (LIFE_TEASER_MARK/LIFE_BRIDGE_MARK, do bước teaser ghép) là ranh giới bền: nhận ra kể cả
 * khi Critic sửa thân làm teaser không còn trong thân. Không marker (nhập tay, dữ liệu cũ) thì tự xác minh: đoạn 2 qua C3 và teaser có thật trong phần còn lại (C4).
 * Không khớp thì `teaser`/`bridge` null và `body` là nguyên content — truyện cũ hoặc đoạn mở đầu thường không bị nhận nhầm.
 */
export function splitLifeTeaser(content: string): LifeTeaserParts {
  const lead = leadParts(content);
  const hasThreeParts = Boolean(lead.first) && Boolean(lead.rest);
  const parts = { teaser: lead.first, bridge: lead.second, body: lead.rest };
  const isLead = hasThreeParts && (lead.isMarked || isLegacyLifeLead(parts));
  if (!isLead) {
    return { teaser: null, bridge: null, body: content };
  }

  return parts;
}

/**
 * Thân truyện khi content có teaser + câu nối ở đầu, nhận diện LỎNG (đoạn 1 đủ độ dài teaser, đoạn 2 qua C3) mà không đòi teaser có trong phần còn lại —
 * dùng cho content đã bị cắt (đoạn đầu nạp từ DB không còn cảnh teaser lấy ở nửa sau). Không có teaser thì trả nguyên content.
 */
export function bodyWithoutLeadTeaser(content: string): string {
  const lead = leadParts(content);
  const hasLead = Boolean(lead.first) && Boolean(lead.rest);
  const isLead = hasLead && (lead.isMarked || (isTeaserLength(lead.first) && !bridgeIssues(lead.second).length));

  return isLead ? lead.rest : content;
}

/** Lỗi teaser + câu nối dài quá mức đọc được trong LIFE_LEAD_MAX_SECONDS giây. */
function leadOverIssue(leadChars: number): string {
  const seconds = String(Math.round(leadChars / LIFE_READING_CHARS_PER_SECOND));

  return promptText(LifePromptKey.TeaserIssueLeadOver, {
    chars: String(leadChars), seconds, maxChars: String(LIFE_LEAD_MAX_CHARS), maxSeconds: String(LIFE_LEAD_MAX_SECONDS),
  });
}

/** Một số tiền viết theo nhóm hàng nghìn vẫn là một chi tiết. */
const NUMERIC_DETAIL = /(?<![\p{L}\d.,])\d+(?:[.,]\d+)*\s*(?:tuổi|năm|tháng|tuần|ngày|giờ|phút|tỷ|tỉ|triệu|nghìn|ngàn|đồng|đô la|cây vàng|chỉ vàng|lần|người|con|km|mét)(?!\p{L})/giu;

/** Mẫu lý lịch chỉ bị loại khi cụm sau "Sau" thật sự là số năm. */
const RETROSPECTIVE_START = /^sau\s+(?:(?:hơn|gần|hụt|đúng|khoảng|chừng|suốt)\s+)?(?:\d+|(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|mốt|tư|lăm|trăm|lẻ|linh)(?:\s+(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|mốt|tư|lăm|trăm|lẻ|linh))*)\s+năm(?!\p{L})/iu;

/** Lời thoại có thể tự giới thiệu một nhân vật khác trước khi người kể xưng tên. */
const QUOTED_INTRODUCTION = /^[ \t]*[—–-][^\n]*|[“"][^”"\n]*(?:[”"]|$)/gmu;

/** Tên riêng sau lời tự giới thiệu, giữ chữ hoa để phân biệt tên với nghề nghiệp. */
const RADIO_INTRO_NAME = /(?:(?:[Tt]ôi|[Cc]háu|[Ee]m|[Cc]on|[Mm]ình) (?:tên(?: là)?|là)|[Tt]ên tôi là) ([\p{Lu}][\p{L}\p{M}]*(?: [\p{Lu}][\p{L}\p{M}]*)*)/u;

/** Với chương cũ thiếu lời tự giới thiệu, câu mời nghe giữ tên nhân vật qua các lượt chấm. */
const PRESENTED_NAME = /(?:câu chuyện|chuyện kể|lời kể)\s+(?:của|về)\s+(?:(?:ông|bà|anh|chị|cô|chú|bác|em)\s+)?(\p{Lu}[\p{L}\p{M}]*(?: \p{Lu}[\p{L}\p{M}]*)*)/u;

/** Đối chiếu định danh được cung cấp với lời tự giới thiệu hoặc thân gốc của chương cũ. */
function namesSourceProtagonist(lead: LeadParts, protagonist?: string): boolean {
  const presenter = lead.second.normalize(UNICODE_FORM).match(PRESENTED_NAME)?.[1];
  const claimedNames = [protagonist, presenter].filter((name): name is string => Boolean(name));
  const body = lead.rest.normalize(UNICODE_FORM);
  const narration = body.slice(0, LIFE_SECOND_EVENT_CHARS).replace(QUOTED_INTRODUCTION, " ");
  const introduction = narration.match(RADIO_INTRO_NAME)?.[1];
  const identity = normalizeText(introduction ?? body);
  const matchesName = (name: string) => containsTerm(identity, name);

  return claimedNames.every(matchesName);
}

/** Giá trị và đơn vị cùng tạo thành một chi tiết; dấu phân cách tiền không chia số thành nhiều chi tiết. */
function numericDetails(text: string): Set<string> {
  const digits = normalizeSpokenQuantities(text);
  const matches = digits.match(NUMERIC_DETAIL) ?? [];
  const normalized = matches.map(detail => detail.toLowerCase().replace(/\s+/g, ""));

  return new Set(normalized);
}

/** Nội dung đang kiểm và bản gốc dùng làm bằng chứng. */
type SourceNumberCheck = {
  /** Lời kể có thể bỏ chi tiết định lượng. */
  text: string;
  /** Bản ghi độc lập với lời kể mới. */
  source: string;
};

/** Một số đã dùng phải khớp cả giá trị lẫn đơn vị với nguồn. */
export function hasSourceNumbers({ text, source }: SourceNumberCheck): boolean {
  const claimed = numericDetails(text);
  const evidence = numericDetails(source);
  const allInSource = [...claimed].every(detail => evidence.has(detail));

  return allInSource;
}

/** Dấu hiệu người dẫn chào, mời nghe hoặc giới thiệu buổi kể. */
const RADIO_GREETING = /(?<!\p{L})(?:chào|mời|thưa|xin gửi|xin gởi|gửi tới|gửi đến|đang nghe|đang lắng nghe|đến với|trở lại với)(?!\p{L})/iu;

/** Khi người kể đang xưng tên, một mệnh đề hồi tưởng ngay sau đó dễ lặp lại tiền đề của lời dẫn. */
const INTRO_RECAP = /(?:^|[,;:]\s*)(?:tôi\s+)?(?:mới|từng|đã|vừa)\s+(.+)/iu;

/** Chỉ nhận định tiền đề trùng khi chính mệnh đề hồi tưởng mở bằng hành động lời dẫn đã kể. */
function narratorRecapIssues(lead: LeadParts): string[] {
  const paragraphs = audibleBodyOpening(lead).split(PARAGRAPH_BREAK);
  const actions = conflictPhrases(lead.first).map(normalizeText).filter(phrase => phrase.includes(" "));
  for (const paragraph of paragraphs) {
    const sentences = sentencesOf(paragraph);
    const index = sentences.findIndex(sentence => RADIO_INTRO_NAME.test(sentence));
    if (index < 0) {
      continue;
    }

    const afterName = sentences[index].split(RADIO_INTRO_NAME).at(-1) ?? "";
    const introduction = [afterName, sentences[index + 1] ?? ""];
    const recap = introduction.map(sentence => normalizeText(sentence.match(INTRO_RECAP)?.[1] ?? ""));
    const repeated = actions.find(action => recap.some(clause => clause === action || clause.startsWith(action + " ")));
    if (repeated) {
      const issue = promptText(LifePromptKey.OpeningIssueRecap, { phrase: repeated });

      return [issue];
    }
  }

  return [];
}

/** Kiểm lời chào và dữ kiện người dẫn thực sự sử dụng. */
function radioTrailerIssues(lead: LeadParts, check: LifeTeaserCheckInput): string[] {
  const issues: string[] = [];
  if (RETROSPECTIVE_START.test(lead.first.normalize(UNICODE_FORM))) {
    issues.push(promptText(LifePromptKey.TrailerIssueRetrospective));
  }
  if (!hasSourceNumbers({ text: lead.first, source: lead.rest })) {
    issues.push(promptText(LifePromptKey.TrailerIssueNumbers));
  }
  if (!usesSourceDialogue({ lead })) {
    issues.push(promptText(LifePromptKey.TrailerIssueDialogue));
  }
  if (!namesSourceProtagonist(lead, check.protagonist)) {
    issues.push(promptText(LifePromptKey.TrailerIssueName));
  }
  const transition = normalizeText(lead.second);
  const namesChannel = !check.channelName || containsTerm(transition, check.channelName);
  if (!namesChannel || !RADIO_GREETING.test(transition)) {
    issues.push(promptText(LifePromptKey.TrailerIssueTransition));
  }

  return issues;
}

/** So toàn thân, kể cả lời thoại cách xa đoạn mở hàng nghìn từ. */
function repeatedOpeningIssues(lead: LeadParts): string[] {
  const leadPhrases = wordNgrams(lead.first, REPEATED_PHRASE_WORDS);
  const bodyPhrases = wordNgrams(lead.rest, REPEATED_PHRASE_WORDS);
  const repeated = [...leadPhrases].find(phrase => bodyPhrases.has(phrase));
  if (!repeated) {
    return [];
  }

  const words = String(REPEATED_PHRASE_WORDS);
  const issue = promptText(LifePromptKey.OpeningIssueOverlap, { words, phrase: repeated });

  return [issue];
}

/** Chấm kiểu mở trên cả thân gốc và thân lưu cùng lời dẫn để lượt duyệt lại giữ cùng kết quả. */
type OpeningEvidenceCheck = {
  /** Lời đọc cuối và thân sẽ được lưu. */
  lead: LeadParts;
  /** Metadata ở bản đang chấm. */
  check: LifeTeaserCheckInput;
  /** Kiểu mở đã chọn. */
  style: OpeningStyle;
};

/** Mỗi lỗi chỉ được phản hồi một lần khi hai bản thân cùng thiếu bằng chứng. */
function openingEvidenceIssues({ lead, check, style }: OpeningEvidenceCheck): string[] {
  if (isRivalOpeningStyle(style)) {
    const spoken = [lead.first, lead.second, lead.rest].filter(Boolean).join(PARAGRAPH_JOINER);

    return rivalOpeningEvidenceIssues(style, spoken);
  }

  const original = check.sourceBody ?? lead.rest;
  const sourceBodies = new Set([lead.rest, original]);
  const issues: string[] = [];
  for (const source of sourceBodies) {
    const sourceLead = { ...lead, rest: source };
    if (style === OpeningStyle.TRAILER) {
      issues.push(...radioTrailerIssues(sourceLead, check));
    } else if (style === OpeningStyle.MID_SCENE && !usesSourceDialogue({ lead: sourceLead, firstOnly: true })) {
      issues.push(promptText(LifePromptKey.OpeningIssueMidScene));
    } else if (style === OpeningStyle.CLOCK && !hasSourceClock(sourceLead)) {
      issues.push(promptText(LifePromptKey.OpeningIssueClock));
    }
  }

  const distinctIssues = [...new Set(issues)];

  return distinctIssues;
}

/** Đầu vào chấm xung đột tiêu đề và biến cố ở phần đầu. */
type LeadEventCheck = {
  /** Lời đọc cuối và thân sẽ được lưu. */
  lead: LeadParts;
  /** Lời hứa của chương đang chấm. */
  promise: LifeTeaserCheckInput["promise"];
  /** Kiểu mở của đối thủ nằm ngay trong thân. */
  isRival: boolean;
};

/** Xung đột tiêu đề và biến cố đầu truyện: kiểu của đối thủ chấm trên ~75 giây đầu ghép, kiểu khác chấm đoạn dẫn và thân sau đó. */
function leadEventIssues({ lead, promise, isRival }: LeadEventCheck): string[] {
  if (isRival) {
    const spoken = [lead.first, lead.second, lead.rest].filter(Boolean).join(" ");
    const rivalConflict = promisedConflictIssues(spoken, promise, LIFE_RIVAL_OPENING_CHARS);
    const rivalEvent = bodyEventIssues(spoken);

    return [...rivalConflict, ...rivalEvent];
  }

  const conflict = promisedConflictIssues(lead.first, promise);
  const event = bodyEventIssues(lead.rest);

  return [...conflict, ...event];
}

/** Chấm nguyên bản ghép và nguồn của chương, kể cả ở lượt duyệt lại. */
export function lifeTeaserIssues(check: LifeTeaserCheckInput): string[] {
  const lead = leadParts(check.content);
  const style = check.openingStyle ?? OpeningStyle.TRAILER;
  const length = lead.first.length;
  const outsideTrailerDuration = length < LIFE_TRAILER_MIN_CHARS || length > LIFE_TRAILER_MAX_CHARS;
  if (style === OpeningStyle.TRAILER && outsideTrailerDuration) {
    return [promptText(LifePromptKey.TeaserIssueLeadLength, { length: String(length), min: String(LIFE_TRAILER_MIN_CHARS), max: String(LIFE_TRAILER_MAX_CHARS) })];
  }

  const spoken = [lead.first, lead.second, lead.rest].filter(Boolean).join(" ");
  const isRival = isRivalOpeningStyle(style);
  const issues = leadEventIssues({ lead, promise: check.promise, isRival });
  const leadChars = length + lead.second.length;
  const isLeadOver = style !== OpeningStyle.TRAILER && !isRival && leadChars > LIFE_LEAD_MAX_CHARS;
  if (isLeadOver) {
    issues.push(leadOverIssue(leadChars));
  }

  const opening = spoken.slice(0, LIFE_OPENING_LISTENING_CHARS);
  issues.push(...repeatedOpeningIssues(lead), ...openingDictionIssues(opening));
  issues.push(...repeatedOpeningMentionIssues({ opening, promise: check.promise }));

  if (style === OpeningStyle.TRAILER) {
    issues.push(...narratorRecapIssues(lead));
  }
  issues.push(...openingEvidenceIssues({ lead, check, style }));

  return issues;
}
