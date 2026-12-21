import { UNICODE_FORM } from "./life-promise";
import {
  LIFE_HASHTAG_COUNT,
  LIFE_CHILD_WORD,
  LIFE_DAUGHTER_IN_LAW_PREFIX,
  LIFE_DAUGHTER_IN_LAW_WORD,
  LIFE_CLAUSE_BREAK,
  LIFE_CLAUSE_JOINER,
  LIFE_FATHER_NEXT_WORDS,
  LIFE_FATHER_OBJECT_FOLLOWERS,
  LIFE_FATHER_OBJECT_VERBS,
  LIFE_FATHER_PARENT_PAIR_OWNERS,
  LIFE_FATHER_PARENT_PAIR_WORDS,
  LIFE_ORDINAL_PREVIOUS_WORDS,
  LIFE_FATHER_OR_COUNT_WORD,
  LIFE_MIN_CHAPTERS,
  LIFE_RELATION_COMPOUNDS,
  LIFE_RELATION_WORDS,
  LIFE_NEUTRAL_CHAPTER_LABEL,
  LIFE_INTRO_BRIDGE,
  LIFE_INTRO_CLOSING,
  LIFE_INTRO_LEAD,
  LIFE_STORY_TAG_MAX_UNKNOWN_WORDS,
  LIFE_STORY_TAG_MAX_WORDS,
  LIFE_STORY_TAG_MIN_KNOWN_WORDS,
  LIFE_STORY_TAG_MIN_WORDS,
  LIFE_THEME_WORDS,
} from "./constants/life-seo.constant";

/** Mọi chữ số trong thẻ. */
const DIGIT = /\d/u;
/** Dấu kết thúc câu hỏi, kể cả dấu hỏi chấm theo sau bởi ngoặc hoặc dấu chấm lửng. */
const QUESTION_END = /\?[\s"'”’)\]….!?]*$/u;
/** Dòng mục lục gồm mốc `mm:ss` hoặc `h:mm:ss` rồi tên cảnh. */
const CHAPTER_LINE = /^(\d+(?::\d{2}){1,2})\s+(\S.*)$/u;
/** Cơ số phút và giây của mốc thời gian. */
const TIME_BASE = 60;
/** Các dạng chuẩn của từ quan hệ sau khi quy biến thể vùng miền. */
const RELATION_FORMS: ReadonlySet<string> = new Set(Object.values(LIFE_RELATION_WORDS));
/** Chữ cái viết hoa mở đầu một từ. */
const CAPITALIZED_WORD = /^\p{Lu}/u;

/**
 * Chuẩn hoá dấu câu trước khi đối chiếu nguyên cụm từ.
 * @param text - Văn bản gốc.
 * @returns Các từ chữ thường cách nhau một dấu cách, còn dấu tiếng Việt.
 */
export function wordsOf(text: string): string {
  const words = text.normalize(UNICODE_FORM).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  return words;
}

/**
 * Hashtag chữ thường liền nhau, không dấu; rỗng khi cụm không còn chữ hoặc số Latin.
 * @param phrase - Cụm thể loại có dấu.
 * @returns Hashtag dạng `#truyentuoigia` hoặc chuỗi rỗng.
 */
export function lifeHashtagOf(phrase: string): string {
  const folded = phrase.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gu, "d");
  const joined = folded.replace(/[^a-z0-9]/gu, "");
  if (!joined) {
    return "";
  }

  return `#${joined}`;
}

/**
 * Hashtag của các thẻ thể loại đầu bảng ưu tiên, bỏ trùng và thẻ không ra hashtag.
 * @param genreTags - Bộ thẻ thể loại xếp theo ưu tiên.
 * @returns Tối đa `LIFE_HASHTAG_COUNT` hashtag.
 */
export function lifeHashtags(genreTags: readonly string[]): string[] {
  const hashtags = genreTags.map(lifeHashtagOf);
  const usable = hashtags.filter(hashtag => hashtag.length > 0);
  const unique = [...new Set(usable)];
  const selected = unique.slice(0, LIFE_HASHTAG_COUNT);

  return selected;
}

/** Truyện đã chuẩn hoá một lần để đối chiếu nhiều thẻ. */
export interface LifeFoldedStory {
  /** Mọi từ (đã quy từ quan hệ) xuất hiện trong truyện. */
  vocabulary: ReadonlySet<string>;
  /** Cả truyện thành một chuỗi từ cách nhau một dấu cách, bọc dấu cách hai đầu để tìm cụm nguyên từ. */
  text: string;
}

/** Thẻ cần đối chiếu với truyện. */
interface LifeGroundedTagInput {
  /** Cụm thô do AI đề xuất. */
  tag: string;
  /** Truyện gốc đã chuẩn hoá, nguồn sự thật duy nhất. */
  story: LifeFoldedStory;
}

/** Tên kênh và bộ thẻ thể loại để dựng đoạn giới thiệu. */
interface LifeChannelIntroInput {
  /** Tên hiển thị của kênh phát hành. */
  channelName: string;
  /** Các cụm thể loại phải xuất hiện nguyên văn trong đoạn. */
  genreTags: readonly string[];
}

/**
 * Đoạn giới thiệu kênh chứa nguyên văn mọi cụm thể loại, để mô tả khớp với tags.
 * @param input - Tên kênh và bộ thẻ thể loại.
 * @returns Đoạn văn một dòng.
 */
export function lifeChannelIntro({ channelName, genreTags }: LifeChannelIntroInput): string {
  const phrases = genreTags.join(", ");
  const intro = `${LIFE_INTRO_LEAD} ${channelName} ${LIFE_INTRO_BRIDGE} ${phrases}. ${LIFE_INTRO_CLOSING}`;

  return intro;
}

/**
 * Đếm từ trong và ngoài vốn từ chủ đề.
 * @param words - Các từ đã chuẩn hoá của một cụm.
 * @returns Số từ thuộc vốn từ và số từ ngoài vốn từ.
 */
function themeWordCounts(words: readonly string[]) {
  const known = words.filter(word => LIFE_THEME_WORDS.has(word)).length;
  const unknown = words.length - known;

  return { known, unknown };
}

/**
 * Từ đầu viết thường nhưng có từ sau viết hoa, tức tên riêng chen trong cụm ("bà Tư bất hiếu").
 * @param tag - Cụm thô do AI đề xuất.
 * @returns true khi có tên riêng chen giữa.
 */
function hasInnerProperNoun(tag: string): boolean {
  const [first, ...inner] = tag.trim().split(/\s+/u);
  const startsLowercase = !CAPITALIZED_WORD.test(first ?? "");
  const hasProperNoun = startsLowercase && inner.some(word => CAPITALIZED_WORD.test(word));

  return hasProperNoun;
}

/**
 * Cụm tìm kiếm theo chủ đề: 2–5 từ, không chữ số, không tên riêng chen giữa, và gần như chỉ gồm từ quan hệ/tình huống.
 * Vật dụng, địa điểm, con số cụ thể của một truyện không ai gõ tìm nên bị loại.
 * @param tag - Cụm thô do AI đề xuất.
 * @returns true khi cụm là chủ đề tìm kiếm hợp lệ.
 */
export function isSearchableStoryTag(tag: string): boolean {
  const phrase = wordsOf(tag);
  const words = phrase ? phrase.split(" ") : [];
  const hasValidLength = words.length >= LIFE_STORY_TAG_MIN_WORDS && words.length <= LIFE_STORY_TAG_MAX_WORDS;
  const hasConcreteDetail = DIGIT.test(tag) || hasInnerProperNoun(tag);
  if (!hasValidLength || hasConcreteDetail) {
    return false;
  }

  const { known, unknown } = themeWordCounts(words);
  const isThematic = known >= LIFE_STORY_TAG_MIN_KNOWN_WORDS && unknown <= LIFE_STORY_TAG_MAX_UNKNOWN_WORDS;

  return isThematic;
}

/**
 * "ba" trong một mệnh đề truyện có chắc là cha không: chỉ các mẫu xưng hô rõ ràng, không bao giờ sau từ chỉ thứ tự/số.
 * @param clause - Các từ của một mệnh đề (không chứa dấu câu).
 * @param index - Vị trí của "ba" trong mệnh đề.
 * @returns true khi "ba" là cha.
 */
function isFatherBa(clause: readonly string[], index: number): boolean {
  const previous = clause[index - 1] ?? "";
  const next = clause[index + 1] ?? "";
  const afterNext = clause[index + 2] ?? "";
  const isOrdinal = LIFE_ORDINAL_PREVIOUS_WORDS.has(previous);
  const isAddress = LIFE_FATHER_NEXT_WORDS.has(next);
  const isOwnedParents = LIFE_FATHER_PARENT_PAIR_WORDS.has(next) && LIFE_FATHER_PARENT_PAIR_OWNERS.has(afterNext);
  const isObject = LIFE_FATHER_OBJECT_VERBS.has(previous) && (next === "" || LIFE_FATHER_OBJECT_FOLLOWERS.has(next));

  return !isOrdinal && (isAddress || isOwnedParents || isObject);
}

/**
 * Quy một từ về dạng chuẩn: "má" thành "mẹ", "bố" thành "cha", "nàng dâu" thành "con dâu".
 * @param words - Các từ của một mệnh đề đã chuẩn hoá chữ thường.
 * @param index - Vị trí của từ cần quy.
 * @param isAddressOnlyFather - true với truyện: "ba" chỉ là cha khi `isFatherBa`; với thẻ (ngắn, do AI viết) "ba" luôn là cha.
 * @returns Dạng chuẩn của từ.
 */
function foldedWord(words: readonly string[], index: number, isAddressOnlyFather: boolean): string {
  const word = words[index];
  const next = words[index + 1] ?? "";
  const isCountOrIdiom = word === LIFE_FATHER_OR_COUNT_WORD && isAddressOnlyFather && !isFatherBa(words, index);
  const isDaughterInLaw = word === LIFE_DAUGHTER_IN_LAW_PREFIX && next === LIFE_DAUGHTER_IN_LAW_WORD;

  if (isCountOrIdiom) {
    return word;
  }
  if (isDaughterInLaw) {
    return LIFE_CHILD_WORD;
  }

  return LIFE_RELATION_WORDS[word] ?? word;
}

/**
 * Chuẩn hoá từ chỉ quan hệ của một mệnh đề về một dạng.
 * @param text - Một mệnh đề hoặc một thẻ.
 * @param isAddressOnlyFather - true với truyện, false với thẻ (xem `foldedWord`).
 * @returns Các từ đã quy dạng chuẩn, theo thứ tự xuất hiện.
 */
function relationFoldedWords(text: string, isAddressOnlyFather: boolean): string[] {
  const words = wordsOf(text).split(" ").filter(Boolean);
  const folded = words.map((_word, index) => foldedWord(words, index, isAddressOnlyFather));

  return folded;
}

/**
 * Chuẩn hoá truyện một lần để đối chiếu mọi thẻ của một lượt; từng mệnh đề riêng để quy tắc từ trước/sau và cụm ghép không vượt dấu câu.
 * @param story - Nội dung truyện gốc.
 * @returns Từ vựng và chuỗi từ đã quy dạng chuẩn.
 */
export function foldLifeStory(story: string): LifeFoldedStory {
  const clauses = story.split(LIFE_CLAUSE_BREAK).map(clause => relationFoldedWords(clause, true));
  const vocabulary = new Set(clauses.flat());
  const text = ` ${clauses.map(words => words.join(" ")).join(LIFE_CLAUSE_JOINER)} `;

  return { vocabulary, text };
}

/**
 * Thẻ chỉ được kể người và quan hệ có trong truyện: mọi từ quan hệ của thẻ phải xuất hiện, cặp ghép như "mẹ chồng" phải đứng liền nhau.
 * @param input - Thẻ do AI đề xuất và nội dung truyện gốc.
 * @returns true khi mọi quan hệ trong thẻ có trong truyện.
 */
export function isStoryGroundedTag({ tag, story }: LifeGroundedTagInput): boolean {
  const tagWords = relationFoldedWords(tag, false);
  const tagText = ` ${tagWords.join(" ")} `;
  const relationsInTag = tagWords.filter(word => RELATION_FORMS.has(word));
  const missingRelation = relationsInTag.some(word => !story.vocabulary.has(word));
  const missingCompound = LIFE_RELATION_COMPOUNDS.some(compound => tagText.includes(` ${compound} `) && !story.text.includes(` ${compound} `));

  return !missingRelation && !missingCompound;
}

/**
 * Lời dẫn phải kết bằng câu hỏi bỏ lửng như mẫu đối thủ.
 * @param description - Phần tóm tắt do AI viết.
 * @returns Lỗi biên tập, hoặc undefined khi đạt.
 */
export function lifeSummaryHookProblem(description: string): string | undefined {
  const trimmed = description.trim();
  if (QUESTION_END.test(trimmed)) {
    return undefined;
  }

  return "Kết lời dẫn bằng một câu hỏi bỏ lửng gợi tò mò, không spoil kết.";
}

/**
 * Số giây của mốc `mm:ss` hoặc `h:mm:ss`.
 * @param clock - Mốc thời gian đã định dạng.
 * @returns Số giây từ đầu video.
 */
export function lifeClockSeconds(clock: string): number {
  const seconds = clock.split(":").reduce((total, part) => total * TIME_BASE + Number(part), 0);

  return seconds;
}

/**
 * Chỉ giữ mục lục YouTube khi đủ điều kiện hiển thị và mọi cảnh có tên thật: từ ba mốc, mốc đầu ở 0:00, không nhãn "Phần N".
 * Không đạt thì bỏ cả khối, vì mục lục toàn "Phần N" không giúp người xem lẫn tìm kiếm.
 * @param lines - Các dòng `mm:ss Tên cảnh`, mỗi dòng một mốc.
 * @returns Khối mục lục đã chuẩn hoá, hoặc chuỗi rỗng khi phải bỏ.
 */
export function publishableChapterLines(lines: string): string {
  const rows = lines.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  const parsed = rows.map(row => CHAPTER_LINE.exec(row));
  const matches = parsed.filter(match => match !== null);
  const allParsed = matches.length === rows.length;
  if (!allParsed || rows.length < LIFE_MIN_CHAPTERS) {
    return "";
  }

  const startsAtZero = lifeClockSeconds(matches[0][1]) === 0;
  const hasNeutralLabel = matches.some(match => LIFE_NEUTRAL_CHAPTER_LABEL.test(match[2].trim()));
  if (!startsAtZero || hasNeutralLabel) {
    return "";
  }

  return rows.join("\n");
}
