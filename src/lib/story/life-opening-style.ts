import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { UNICODE_FORM } from "./life-promise";
import { bridgeStopWords, lifeConflictTerms } from "./life-teaser-lexicon";
import { containsTerm, normalizeText, normalizeSpokenQuantities, sentencesOf, termHits, wordNgrams } from "./life-teaser-text";
import type { LifeTeaserCheckInput } from "./life-teaser";

/** Văn bản mở và văn bản nguồn sau bước tách marker. */
type LeadParts = {
  /** Lời mở đã bỏ marker. */
  first: string;
  /** Câu chuyển hoặc chào kênh. */
  second: string;
  /** Thân nguyên bản. */
  rest: string;
};

/** Tốc độ đọc thật (ký tự/giây, gồm khoảng nghỉ): trung vị 13 video đã đăng (12,6–13,4 ký tự/giây, 14/12/2026). */
export const LIFE_READING_CHARS_PER_SECOND = 13;

/** Thời lượng tối đa trước khi nhắc xung đột. */
const CONFLICT_WINDOW_SECONDS = 20;

/** Khoảng người nghe phải nhận ra xung đột mà tiêu đề hứa. */
const CONFLICT_WINDOW_CHARS = CONFLICT_WINDOW_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Sáu từ liên tiếp tạo thành một cụm bị lặp, bất kể viết hoa hay ngắt câu. */
export const REPEATED_PHRASE_WORDS = 6;

/** Động từ cần tân ngữ mới xác định được xung đột (bỏ vợ, ký đơn, ép cưới…). */
const CONFLICT_ACTION_OBJECT = /(?<!\p{L})(?:bỏ|ép|đuổi|kiện|giấu|tranh|tước|đòi|cắt|xé|hủy|huỷ|cướp|giam|nhốt|tịch thu|đuổi khỏi|bắt ép)\s+\p{L}+(?!\p{L})/gu;

/** Vai vế, đơn vị thời gian và các từ thường đi kèm tên người trong tiêu đề. */
const TITLE_CONTEXT_WORDS = new Set("mẹ cha bố ba má ông bà anh chị em cô chú bác con dâu rể vợ chồng người đàn trai gái tên nhà tuổi năm tháng ngày giờ trước sau xưa khi giữa của tôi để rồi và có này ấy từ đến về hôm nay một những các trong ngoài thấy sau đó đang được tại ở tỉnh huyện thành phố vì không là bị cho đã vẫn cũng nhưng thì nữa".split(" "));

/** Dấu gạch thoại có thể ở giữa một đoạn văn đã nối thành một dòng. */
const DIRECT_SPEECH = /[“"]([^”"\n]+)[”"]|(?:^|[.!?…:]\s*)[—–-][ \t]+([^.!?…\n]+[.!?…]?)/gmu;

/** Một lượt thoại trong thân có thể kéo dài nhiều câu trên cùng dòng gạch thoại. */
const SOURCE_SPEECH = /[“"]([^”"\n]+)[”"]|(?:^|[.!?…:]\s*)[—–-][ \t]*([^\n]+?)(?=[.!?…:][ \t]+[—–-]|$)/gmu;

/** Mốc giờ hoặc thời lượng; tiếng đếm âm thanh không phải đơn vị thời gian. */
const CLOCK_TIME = /(?<![\p{L}\d])(?:\d{1,2}:\d{2}|\d+\s*(?:giờ|phút))(?!\p{L})/gu;

/** "Tiếng" chỉ biểu thị thời lượng trong ngữ cảnh đếm ngược hoặc chờ. */
const CLOCK_WAIT = /(?:chỉ còn|còn|sau|trong vòng|chờ|đợi|mất)\s+(\d+)\s+tiếng(?!\p{L}|\s+(?:thét|chuông|hét|gọi|khóc|gõ|nổ|quát))/gu;

/** Hạn không có số phải gắn với sự kiện cụ thể sau cụm báo hạn. */
const DEADLINE = /(?<!\p{L})(?:hạn chót|hạn cuối|chậm nhất|trước khi|trước lúc)\s+\p{L}+(?:\s+\p{L}+){1,2}/gu;

/** Mốc định lượng gắn với thời gian, so cùng đơn vị ở lời dẫn và thân. */
const TIME_DETAIL = /(?<![\p{L}\d])\d+\s*(?:năm|tháng|tuần|ngày|giờ|phút)(?!\p{L})/gu;

/** Cửa sổ nghe thử hai phút đầu, theo tốc độ đọc của kênh. */
const REPEAT_WINDOW_SECONDS = 120;

/** Cửa sổ ước lượng trên toàn bộ lời đọc, gồm cả câu chào. */
export const LIFE_OPENING_LISTENING_CHARS = REPEAT_WINDOW_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Mỗi mốc hoặc cụm nhận diện tiền đề được nhắc tối đa hai lần. */
export const LIFE_OPENING_MAX_MENTIONS = 2;

/** Ba từ ngữ cảnh giúp nhận ra cách gọi một tình tiết trên tiêu đề. */
const IDENTIFIER_WORDS = 3;

/** Cụm định danh cần hai từ nội dung để loại tổ hợp vai vế và hư từ thường gặp. */
const MIN_IDENTIFIER_CONTENT_WORDS = 2;

/** Tên ghép giữ nguyên thứ tự các âm tiết. */
const CAPITALIZED_NAME = /(?<!\p{L})\p{Lu}[\p{Ll}\p{M}]*(?:[ \t]+\p{Lu}[\p{Ll}\p{M}]*)*/gu;

/** Các động từ hoặc cụm hành động mang xung đột có trong tiêu đề hoặc lời hứa. */
export function conflictPhrases(text: string): string[] {
  const source = normalizeText(text);
  const known = lifeConflictTerms().filter(term => containsTerm(source, term));
  const actionObjects = source.match(CONFLICT_ACTION_OBJECT) ?? [];
  const phrases = [...known, ...actionObjects];

  return phrases;
}

/** Chỉ dùng cụm hai từ nội dung khi không có hành động nào thuộc từ điển (ví dụ ghép gan). */
function matchesDistinctivePhrase(opening: string, promise: NonNullable<LifeTeaserCheckInput["promise"]>): boolean {
  const stopWords = bridgeStopWords();
  const properNames = opening.match(CAPITALIZED_NAME) ?? [];
  const properPhrases = properNames.flatMap(name => [...wordNgrams(name, 2)]);
  const excluded = new Set(properPhrases);
  const openingPhrases = wordNgrams(opening, 2);
  const candidatePhrases = [...wordNgrams(promise.title, 2), ...wordNgrams(promise.scene, 2)];
  const isSpecific = (word: string) => /^\p{L}+$/u.test(word) && !TITLE_CONTEXT_WORDS.has(word) && !stopWords.has(word);
  const matches = candidatePhrases.some(phrase => openingPhrases.has(phrase) && !excluded.has(phrase) && phrase.split(" ").every(isSpecific));

  return matches;
}

/** Xét lời hứa trong dàn ý khi tiêu đề thiếu cụm hành động có thể đối chiếu. */
export function promisedConflictIssues(opening: string, promise: LifeTeaserCheckInput["promise"], windowChars = CONFLICT_WINDOW_CHARS): string[] {
  if (!promise) {
    return [];
  }

  const normalized = opening.normalize(UNICODE_FORM);
  const prefix = normalized.slice(0, windowChars);
  const cutInsideWord = /[\p{L}\p{N}]$/u.test(prefix) && /^[\p{L}\p{N}]/u.test(normalized.slice(windowChars));
  const complete = cutInsideWord ? prefix.replace(/[\p{L}\p{N}]+$/u, "") : prefix;
  const titleTerms = conflictPhrases(promise.title);
  const expected = titleTerms.length ? titleTerms : conflictPhrases(promise.scene);
  const matchesPromise = expected.length ? termHits(complete, expected) > 0 : matchesDistinctivePhrase(complete, promise);
  if (matchesPromise) {
    return [];
  }

  const seconds = String(Math.round(windowChars / LIFE_READING_CHARS_PER_SECOND));
  const issue = promptText(LifePromptKey.OpeningIssuePromise, { seconds });

  return [issue];
}

/** Với mở giữa cảnh, chỉ câu đầu tiên mới chứng minh được truyện bắt đầu bằng thoại. */
type SourceDialogueCheck = {
  /** Phần mở và văn bản gốc. */
  lead: LeadParts;
  /** Đối chiếu ngay lượt thoại mở đầu cảnh. */
  firstOnly?: boolean;
};

/** Chuẩn hóa từng câu riêng để phép đối chiếu không thể cắt giữa câu hoặc ghép qua lượt thoại. */
function dialogueSentenceSequence(turn: string): string {
  const sentences = sentencesOf(turn).map(normalizeText).filter(Boolean);

  return sentences.join("\n");
}

/** Mở giữa cảnh cần thoại nguồn ngay đầu câu. Với trailer, chỉ kiểm những câu được trích. */
export function usesSourceDialogue({ lead, firstOnly }: SourceDialogueCheck): boolean {
  const turns = Array.from(lead.rest.matchAll(SOURCE_SPEECH), match => match[1] ?? match[2]);
  const spokenTurns = turns.map(turn => `\n${dialogueSentenceSequence(turn)}\n`);
  const quotes = Array.from(lead.first.matchAll(DIRECT_SPEECH));
  const inSource = (match: RegExpMatchArray) => {
    const quote = dialogueSentenceSequence(match[1] ?? match[2]);
    const wholeSentences = `\n${quote}\n`;

    return quote.length > 0 && spokenTurns.some(turn => turn.includes(wholeSentences));
  };
  if (firstOnly) {
    const first = quotes[0];

    return first?.index === 0 && inSource(first);
  }

  return quotes.every(inSource);
}

/** Dùng cùng biểu diễn số giờ trong hai phía (10:00 = 10 giờ). */
function clockCues(text: string): string[] {
  const quantities = normalizeSpokenQuantities(text.normalize(UNICODE_FORM));
  const times = quantities.match(CLOCK_TIME) ?? [];
  const canonicalTimes = times.map(time => time.replace(/:00$/u, " giờ").replace(/\s+/gu, ""));
  const waits = Array.from(quantities.matchAll(CLOCK_WAIT), match => match[1] + "giờ");
  const cues = [...canonicalTimes, ...waits];

  return cues;
}

/** Mọi mốc giờ mà phần mở nêu phải có trong thân; nếu thiếu giờ thì dùng hạn sự kiện nguyên văn. */
export function hasSourceClock(lead: LeadParts): boolean {
  const opening = lead.first.slice(0, CONFLICT_WINDOW_CHARS);
  const cues = clockCues(opening);
  if (cues.length) {
    const source = new Set(clockCues(lead.rest));
    const supported = cues.every(cue => source.has(cue));

    return supported;
  }

  const limits = opening.toLowerCase().match(DEADLINE) ?? [];
  const source = normalizeText(lead.rest);
  const supported = limits.some(limit => containsTerm(source, limit));

  return supported;
}

/** Phần thân còn được nghe sau khi lời mở và câu chuyển đã chiếm một phần của hai phút. */
export function audibleBodyOpening(lead: LeadParts): string {
  const introduction = [lead.first, lead.second].filter(Boolean).join(" ");
  const available = LIFE_OPENING_LISTENING_CHARS - introduction.length - 1;
  const bodyChars = Math.max(0, available);
  const opening = lead.rest.slice(0, bodyChars);

  return opening;
}

/** Phần lời đọc trong cửa sổ hai phút và lời hứa được chọn cho chương. */
type OpeningMentionCheck = {
  /** Lời dẫn, lời chào và thân theo thứ tự phát. */
  opening: string;
  /** Tiêu đề và cảnh làm nguồn cho cụm định danh. */
  promise?: LifeTeaserCheckInput["promise"];
};

/** Đếm mốc trên toàn cửa sổ, cùng các cụm định danh lấy từ lời hứa cụ thể của chương. */
export function repeatedOpeningMentionIssues({ opening, promise }: OpeningMentionCheck): string[] {
  const normalized = normalizeSpokenQuantities(normalizeText(opening));
  const times = normalized.match(TIME_DETAIL) ?? [];
  const sources = promise ? [promise.title, promise.scene] : [];
  const actions = sources.flatMap(conflictPhrases).map(normalizeText);
  const conflictIdentifiers = actions.filter(phrase => phrase.includes(" "));
  const titlePhrases = sources.flatMap(source => [...wordNgrams(source, IDENTIFIER_WORDS)]);
  const distinctivePhrases = titlePhrases.filter(phrase =>
    phrase.split(" ").filter(word => !TITLE_CONTEXT_WORDS.has(word)).length >= MIN_IDENTIFIER_CONTENT_WORDS);
  const candidates = new Set([...times, ...conflictIdentifiers, ...distinctivePhrases]);
  const text = " " + normalized + " ";
  const issues: string[] = [];
  for (const phrase of candidates) {
    const wholePhrase = "(?<= )" + phrase + "(?= )";
    const occurrences = new RegExp(wholePhrase, "gu");
    const mentions = Array.from(text.matchAll(occurrences)).length;
    if (mentions > LIFE_OPENING_MAX_MENTIONS) {
      issues.push(promptText(LifePromptKey.OpeningIssueRepeatedTime, { phrase }));
    }
  }

  return issues;
}
