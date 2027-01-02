import { UNICODE_FORM } from "./life-promise";
import { formatTimestamp } from "@/../pipeline/compile-plan";
import { AI_NOTE } from "@/lib/seo-optimize";
import { cleanTags, youtubeTagText } from "@/lib/youtube-tags";
import { DESCRIPTION_BYTE_LIMIT } from "./constants/visual-format.constant";
import { LIFE_DESCRIPTION_CREDIT_RESERVE_BYTES } from "./constants/life-seo.constant";
import { foldLifeStory, isSearchableStoryTag, isStoryGroundedTag, lifeChannelIntro, lifeClockSeconds, lifeHashtags, publishableChapterLines, wordsOf } from "./life-seo";
import { FICTION_NOTICE, LARGER_SPOKEN_QUANTITY_PREFIX, QUANTITY_TENS, QUANTITY_PREFIX_CONTEXT_CHARS, SPOKEN_SOURCE_QUANTITY, SPOKEN_TEN, VIETNAMESE_QUANTITY_DIGITS, MAX_PUBLIC_TAGS, MAX_STORY_TAGS, MIN_PUBLIC_TAGS, MIN_STORY_TAGS, LIFE_SUMMARY_SENTENCE_WORD_LIMIT, LIFE_PUBLIC_TITLE_LIMIT } from "./constants/life-publication.constant";

/** Tên hiển thị và URL của chính kênh phát hành. */
export interface LifeMetadataChannel {
  /** Tên dùng làm tag. */
  name: string;
  /** URL handle hoặc URL theo ID của cấu hình cũ. */
  url: string;
}

/** Mốc theo giây của bản dựng hoặc mô tả đã phát hành. */
export interface LifeTimestamp {
  /** Thời điểm bắt đầu trong video. */
  start: number;
  /** Tên cảnh công khai. */
  title: string;
}

/** Đầu vào kiểm metadata trước khi đăng. */
interface LifePublicationInput {
  /** Trường metadata do AI đề xuất. */
  draft: { title: string; description: string; tags: readonly string[] };
  /** Tình tiết gốc, dùng đối chiếu lời thoại và tag riêng. */
  story: string;
  /** Kênh đăng video, lấy từ cài đặt YouTube. */
  channel: LifeMetadataChannel;
  /** Bộ thẻ thể loại của kênh: vào tags, đoạn giới thiệu và hashtag của mô tả. */
  genreTags: readonly string[];
  /** Mốc thời gian có bằng chứng từ bản dựng. */
  timestamps?: readonly LifeTimestamp[];
}

/** Dấu vết sản xuất và định danh trong văn bản dành cho khán giả. */
const INTERNAL_TEXT = /(?<![\p{L}\p{N}])chương\s*(?:#?\d+|đầu|cuối|này|sau|trước|thứ\s+\S+)|(?<![\p{L}\p{N}])(?:hết|sang)\s+chương(?!\s+trình)|(?<![\p{L}\p{N}])tập\s*#?\s*\d+|\b(?:id|[a-z][\w-]*[_-]id|chapterId|videoId|sceneId|seriesId|stepId|pipeline|scene[-_]prompts?|thumbnail|render|story[-_]architect|script[-_]critic|tts|seo|storyboard|agent|i2v|qc)\b|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|\b(?=[\w-]{11}\b)(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{11}\b/iu;
/** Tên nhân vật có xưng hô và cụm sinh hoạt chứa từ đồng âm với nhãn sản xuất. */
const NARRATIVE_PHRASE = /(?<![\p{L}\p{N}])(?:(?:ông|bà|cụ|bác|cô|chú|anh|chị|em|thầy|mợ|dì|cậu|cha|mẹ|con|bé|bạn|bố|cháu|tên)\s+chương|(?:bài|học|thực|luyện|diễn|ôn|sưu)\s+tập)(?![\p{L}\p{N}])/giu;
/** Cụm thay thế chi tiết của cú lật. */
const VAGUE_ENDING = /cái kết đắng|bất ngờ|không ai ngờ/iu;
/** Giữ nguyên số thập phân và đơn vị để tách tiền, tuổi và thời gian. */
const SOURCE_QUANTITY = /(?<![\p{L}\p{N}])\d+(?:[.,]\d+)*(?:\s*(?:phần trăm|tỷ|tỉ|triệu|nghìn|ngàn|đồng|USD|năm|tháng|tuần|ngày|giờ|phút|tuổi|lần|căn|mảnh|cuốn|tờ|chỉ|lượng|chiếc|cây|con|người|đứa|đêm|%)(?![\p{L}\p{N}]))?/giu;
/** Dạng câu thoại có dấu mở và đóng tương ứng. */
const QUOTED_SPEECH = /“([^”\n]+)”|"([^"\n]+)"/u;
/** Dòng mục lục đã xuất bản, có thể có dấu gạch ngăn tên cảnh. */
const PUBLISHED_TIMESTAMP = /^\s*((?:\d+:)?\d{1,2}:[0-5]\d)\s+[–—-]?\s*(\S.*)$/u;
/** Ba từ liên tiếp đủ đặt một cảnh/vật cụ thể vào vế lật. */
const DETAIL_WORDS = 3;

/** Chỉ bỏ cụm đã rõ nghĩa khi dò nhãn, giữ nguyên nội dung phát hành. */
function containsProductionText(text: string): boolean {
  const narrative = text.normalize(UNICODE_FORM).replace(NARRATIVE_PHRASE, " ");
  const hasProductionText = INTERNAL_TEXT.test(narrative);

  return hasProductionText;
}

/** Nhận lại các mốc có thật khi cập nhật mô tả của video đã dựng. */
export function storedLifeTimestamps(description: string): LifeTimestamp[] {
  const timestamps: LifeTimestamp[] = [];
  for (const line of description.split(/\r?\n/u)) {
    const match = PUBLISHED_TIMESTAMP.exec(line);
    if (match) {
      timestamps.push({ start: lifeClockSeconds(match[1]), title: match[2] });
    }
  }

  return timestamps;
}

/** Dùng tên trung tính cho nhãn cảnh cũ có dấu vết sản xuất, giữ đúng thời điểm. */
export function lifeTimestampLines(marks: readonly LifeTimestamp[]): string {
  const formatMark = ({ start, title }: LifeTimestamp, index: number) => {
    const safeTitle = containsProductionText(title) || !title.trim() ? `Phần ${index + 1}` : title.trim().replace(/\s+/gu, " ");
    const line = `${formatTimestamp(start)} ${safeTitle}`;

    return line;
  };
  const lines = marks.map(formatMark).join("\n");

  return lines;
}

/**
 * Chọn tối đa `MAX_STORY_TAGS` cụm tìm kiếm theo chủ đề do AI đề xuất, sau khi loại tên kênh, thẻ thể loại và chi tiết rời của truyện.
 * @param publication - Bản nháp, kênh và bộ thẻ thể loại.
 * @returns Các cụm riêng của truyện, giữ nguyên chữ AI viết.
 */
function storyTagSelection(publication: LifePublicationInput) {
  const reservedNames = [publication.channel.name, ...publication.genreTags].map(wordsOf);
  const reserved = new Set(reservedNames);
  const story = foldLifeStory(publication.story);
  const storyTags: string[] = [];
  for (const tag of publication.draft.tags) {
    const phrase = wordsOf(tag);
    const isNew = !reserved.has(phrase);
    const isStoryTag = isNew && isSearchableStoryTag(tag) && isStoryGroundedTag({ tag, story });
    if (isStoryTag) {
      storyTags.push(tag.trim());
      reserved.add(phrase);
    }
  }

  const selected = storyTags.slice(0, MAX_STORY_TAGS);

  return selected;
}

/** Ngữ cảnh đối chiếu tiêu đề với nội dung gốc. */
interface StoryTitleEvidence {
  /** Tiêu đề đề xuất hoặc đã xuất bản. */
  title: string;
  /** Văn bản gốc xác nhận các tình tiết. */
  story: string;
}

/** Chi tiết nguồn phải nằm ở vế lật sau cụm chung chung. */
function hasGroundedPayoff({ title, story }: StoryTitleEvidence): boolean {
  const vagueTail = VAGUE_ENDING.exec(title);
  if (!vagueTail) {
    return true;
  }

  const payoff = title.slice(vagueTail.index + vagueTail[0].length);
  const details = wordsOf(payoff).replace(/cho kẻ bội bạc|của kẻ bội bạc|không thể tin nổi/gu, "").split(" ");
  const source = ` ${wordsOf(story)} `;
  const matchesPayoff = (_word: string, index: number) => {
    const phrase = details.slice(index, index + DETAIL_WORDS);
    const found = phrase.length === DETAIL_WORDS && source.includes(` ${phrase.join(" ")} `);

    return found;
  };
  const grounded = details.some(matchesPayoff);

  return grounded;
}

/** Chuẩn hoá số đọc 1–99 cùng đơn vị; giữ nguyên các số lớn chưa hỗ trợ. */
function normalizedQuantities(text: string): string[] {
  const source = text.normalize(UNICODE_FORM).toLowerCase().replace(/\s+/gu, " ");
  const convertQuantity = (quantity: string, spoken: string, unit: string, offset: number) => {
    const prefixStart = Math.max(0, offset - QUANTITY_PREFIX_CONTEXT_CHARS);
    const prefix = source.slice(prefixStart, offset);
    if (LARGER_SPOKEN_QUANTITY_PREFIX.test(prefix)) {
      return quantity;
    }

    const words = spoken.split(/\s+/u);
    const first = words[0];
    if (words.length === 1 && first !== SPOKEN_TEN) {
      return `${VIETNAMESE_QUANTITY_DIGITS[first]} ${unit}`;
    }

    const isTeen = first === SPOKEN_TEN;
    const tens = isTeen ? QUANTITY_TENS : VIETNAMESE_QUANTITY_DIGITS[first] * QUANTITY_TENS;
    const last = words.at(-1) ?? "";
    const units = VIETNAMESE_QUANTITY_DIGITS[last] ?? 0;
    const value = tens + units;

    return `${value} ${unit}`;
  };
  const numericSource = source.replace(SPOKEN_SOURCE_QUANTITY, convertQuantity);
  const matches = numericSource.match(SOURCE_QUANTITY) ?? [];
  const quantities = matches.map(value => value.replace(/\s+/gu, "").replace("tỉ", "tỷ"));

  return quantities;
}

/** Kiểm con số, lời thoại và chi tiết ở chính vế lật của tiêu đề. */
export function lifePublicTitleProblem(evidence: StoryTitleEvidence): string | undefined {
  const title = evidence.title.normalize(UNICODE_FORM);
  const story = evidence.story.normalize(UNICODE_FORM);
  const quote = QUOTED_SPEECH.exec(title);
  const numbers = normalizedQuantities(title);
  const originalQuantities = normalizedQuantities(story);
  const sourceNumbers = new Set(originalQuantities);
  const source = ` ${wordsOf(story)} `;
  const invalidFormat = !title.trim() || title.length > LIFE_PUBLIC_TITLE_LIMIT || /[\r\n<>]/u.test(title) || containsProductionText(title);
  if (invalidFormat) {
    return `Tiêu đề cần một dòng công khai, tối đa ${LIFE_PUBLIC_TITLE_LIMIT} ký tự.`;
  }

  const invalidNumber = numbers.some(number => !sourceNumbers.has(number));
  const invalidQuote = quote && !source.includes(` ${wordsOf(quote[1] ?? quote[2])} `);
  const lacksGroundedHook = (!quote && !numbers.length) || invalidNumber || invalidQuote;
  if (lacksGroundedHook) {
    return "Dùng số xuất hiện trong truyện hoặc câu thoại thật trong ngoặc kép.";
  }

  if (!hasGroundedPayoff({ title, story })) {
    return "Thay cụm kết chung chung bằng hành động hoặc vật chứng cụ thể trong truyện.";
  }

}

/** Xếp tên kênh và tag tình tiết trước để giữ chỗ khi áp trần YouTube. */
function publicationTags(publication: LifePublicationInput) {
  const tags = [publication.channel.name, ...storyTagSelection(publication), ...publication.genreTags];
  const seen = new Set<string>();
  const firstOccurrence = (tag: string) => {
    const key = wordsOf(tag);
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    return true;
  };
  const unique = tags.filter(firstOccurrence);
  const limited = unique.slice(0, MAX_PUBLIC_TAGS);
  const cleaned = cleanTags(limited, true, publication.channel.name);

  return cleaned;
}

/** Validate the introduction before it becomes part of the owner's reviewed copy. */
export function lifeDescriptionProblems(description: string): string[] {
  const issues: string[] = [];
  const body = description.trim().normalize(UNICODE_FORM);
  const hasUnpublishableBody = !body || containsProductionText(body) || /https?:\/\/|^\s*\d+:\d\d\s/imu.test(body);
  if (hasUnpublishableBody) {
    issues.push("Chỉ viết phần giới thiệu truyện, bỏ ID, chương/tập, tên bước sản xuất, link và mốc tự đặt.");
  }
  const sentences = new Intl.Segmenter("vi", { granularity: "sentence" }).segment(body);
  const hasLongSentence = Array.from(sentences).some(({ segment }) => segment.trim().split(/\s+/u).length > LIFE_SUMMARY_SENTENCE_WORD_LIMIT);
  if (hasLongSentence) {
    issues.push(`Chia lời dẫn thành câu ngắn, tối đa ${LIFE_SUMMARY_SENTENCE_WORD_LIMIT} từ mỗi câu.`);
  }

  return issues;
}

/** Tóm tắt không có hashtag tự viết, vì máy dựng hashtag từ thẻ thể loại. */
const HASHTAG_IN_TEXT = /(?<![\p{L}\p{N}])#\p{L}/u;

/**
 * Số byte UTF-8 của mô tả.
 * @param text - Văn bản cần đo.
 * @returns Số byte.
 */
function byteLengthOf(text: string): number {
  const bytes = new TextEncoder().encode(text).length;

  return bytes;
}

/** Trần byte của mô tả trước khi nối ghi công nhạc và ảnh. */
const DESCRIPTION_BYTE_BUDGET = DESCRIPTION_BYTE_LIMIT - LIFE_DESCRIPTION_CREDIT_RESERVE_BYTES;

/** Dòng mục lục đã dựng, cùng mô tả chứa phần công bố AI. */
interface LifeTimedDescription {
  /** Mô tả phát hành trước khi ghép mục lục. */
  description: string;
  /** Mốc đã đo, mỗi dòng gồm thời điểm và nhãn. */
  lines: string;
}

/**
 * Chèn mục lục đạt chuẩn trước phần công bố và liên kết kênh; mục lục toàn nhãn thứ tự hoặc thiếu mốc bị bỏ.
 * @param input - Mô tả đã ghép và các dòng mục lục đã đo.
 * @returns Mô tả có hoặc không có mục lục.
 */
export function appendLifeTimestampLines({ description, lines }: LifeTimedDescription): string {
  const publishable = publishableChapterLines(lines);
  if (!publishable) {
    return description;
  }

  const footerStart = description.indexOf(AI_NOTE);
  const body = footerStart < 0 ? description : description.slice(0, footerStart).trimEnd();
  const footer = footerStart < 0 ? "" : description.slice(footerStart);
  const withMarks = [body, publishable, footer].filter(Boolean).join("\n\n");
  const fits = byteLengthOf(withMarks) <= DESCRIPTION_BYTE_BUDGET;
  if (!fits) {
    return description;
  }

  return withMarks;
}

/**
 * Mô tả theo mẫu đối thủ: tiêu đề, tóm tắt, giới thiệu kênh chứa thẻ, hashtag, mục lục, công bố AI, miễn trừ, đăng ký.
 * @param publication - Bản nháp, kênh và bộ thẻ thể loại.
 * @param lines - Dòng mục lục đã đo, rỗng khi không có.
 * @returns Mô tả hoàn chỉnh trước khi nối ghi công nhạc.
 */
function composedDescription(publication: LifePublicationInput, lines: string): string {
  const title = publication.draft.title.trim();
  const body = publication.draft.description.trim();
  const summary = body.startsWith(title + "\n") ? body.slice(title.length).trim() : body;
  const intro = lifeChannelIntro({ channelName: publication.channel.name, genreTags: publication.genreTags });
  const hashtags = lifeHashtags(publication.genreTags).join(" ");
  const subscribe = `🔔 Đăng ký kênh ${publication.channel.name}: ${publication.channel.url}?sub_confirmation=1`;
  const withNotices = [title, summary, intro, hashtags, AI_NOTE, FICTION_NOTICE, subscribe].filter(Boolean).join("\n\n");
  const description = appendLifeTimestampLines({ description: withNotices, lines });

  return description;
}

/**
 * Lỗi khuôn của mô tả: hashtag tự viết và vượt trần byte. Bản chủ kênh duyệt phạm lỗi này thì AI không sửa được.
 * @param publication - Bản nháp, kênh và bộ thẻ thể loại.
 * @returns Danh sách lỗi; rỗng khi đạt.
 */
export function lifeDescriptionShapeProblems(publication: LifePublicationInput): string[] {
  const issues: string[] = [];
  if (HASHTAG_IN_TEXT.test(publication.draft.description)) {
    issues.push("Không tự viết hashtag trong lời dẫn; máy thêm hashtag theo thẻ thể loại.");
  }

  const isOverBudget = byteLengthOf(composedDescription(publication, "")) > DESCRIPTION_BYTE_BUDGET;
  if (isOverBudget) {
    issues.push("Lời dẫn quá dài so với trần 5000 byte của mô tả YouTube; rút gọn còn 2–3 câu.");
  }

  return issues;
}

/** Lời nhắc AI bù thẻ; hết lượt sửa mà chỉ còn lỗi này thì video vẫn được đi tiếp. */
export const STORY_TAG_SHORTAGE = `Tags cần ${MIN_STORY_TAGS}–${MAX_STORY_TAGS} cụm người xem hay gõ tìm (2–5 từ, không số, không vật dụng hay địa điểm riêng của truyện) như “mẹ chồng nàng dâu”, “mẹ già bị con đuổi”.`;

/**
 * Trả lỗi biên tập cho một lượt sinh lại, dựa trên truyện gốc.
 * @param publication - Bản nháp, truyện, kênh và bộ thẻ thể loại.
 * @returns Danh sách lỗi; rỗng khi đạt.
 */
export function lifePublicationProblems(publication: LifePublicationInput): string[] {
  const issues: string[] = [];
  const titleIssue = lifePublicTitleProblem({ title: publication.draft.title, story: publication.story });
  if (titleIssue) {
    issues.push(titleIssue);
  }
  issues.push(...lifeDescriptionProblems(publication.draft.description));
  issues.push(...lifeDescriptionShapeProblems(publication));

  const storyTags = storyTagSelection(publication);
  const tags = publicationTags(publication);
  const storyTagCount = storyTags.filter(tag => tags.includes(tag)).length;
  const incompleteTags = storyTagCount < MIN_STORY_TAGS || tags.length < MIN_PUBLIC_TAGS || !tags.includes(youtubeTagText(publication.channel.name));
  if (incompleteTags) {
    issues.push(STORY_TAG_SHORTAGE);
  }

  return issues;
}

/** Ghép metadata đã kiểm với URL kênh cấu hình và các mốc của bản dựng. */
export function composeLifePublication(publication: LifePublicationInput) {
  const issues = lifePublicationProblems(publication);
  if (issues.length) {
    throw new Error(issues.join(" "));
  }

  const composed = assembleLifePublication(publication);

  return composed;
}

/**
 * Ghép như `composeLifePublication` nhưng không chặn lỗi; chỉ dùng cho bản chủ kênh sẽ sửa tay trước khi đăng.
 * @param publication - Bản nháp, truyện, kênh và bộ thẻ thể loại.
 * @returns Tiêu đề, mô tả và thẻ đã ghép.
 */
export function assembleLifePublication(publication: LifePublicationInput) {
  const title = publication.draft.title.trim();
  const marks = lifeTimestampLines(publication.timestamps ?? []);
  const description = composedDescription(publication, marks);
  const tags = publicationTags(publication);

  return { title, description, tags };
}
