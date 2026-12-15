import { LIFE_THUMB_MAX_CHARS, lifeThumbTextProblems } from "@/lib/story/life-thumb";
import { UNICODE_FORM } from "@/lib/story/life-promise";
import { splitHookLines } from "./thumb-blast";
import { LIFE_CAPTION_FRAGMENT, LIFE_CAPTION_LIMITS } from "./constants/life-thumbnail-caption.constant";

/** Ngắt vế tại dấu câu nhưng giữ nguyên các số tiền như 2,5 tỷ hoặc 1.200 đồng. */
const TITLE_CLAUSE_BREAK = /[,.;:](?!\d)|\s+[—–-]\s+/u;
/** Một cụm số và đơn vị luôn hiển thị trên cùng dòng. */
const QUANTITY = /(\d[\d.,]*)\s+(\p{L}+)/gu;
/** Bảo toàn cụm số khi chia từ để dàn chữ. */
const WORD_JOINER = "\u2060";
/** Giới hạn số dòng và độ dài một dòng ở cỡ chữ lớn. */
const MAX_LINES = 3;
/** Trần đọc ở cỡ 160px; đoạn dài kết thúc ở ranh giới từ và mang dấu lược. */
const MOBILE_LINE_CHARS = 20;
/** Vế điều kiện phải giữ cả giả định và kết quả. */
const CONDITIONAL = /(?:^|\s)(?:NẾU|HỄ|GIẢ SỬ|GIÁ NHƯ)(?:\s|$)/u;
/** Kết quả hoặc vật chứng xuất hiện sau những liên từ này. */
const EVENT_BOUNDARY = /\s+(?:THÌ|ĐẾN KHI|KHI PHÁT HIỆN)\s+/u;
/** Trạng ngữ vị trí ở cuối không phải là tân ngữ của biến cố. */
const FINAL_POSITION = /\s+TRƯỚC MẶT$/u;
/** Số ký tự tối đa để giữ nguyên một vế trên một dòng. */
const LARGE_TYPE_LINE_CHARS = 24;
/** Số từ dành cho biến cố ở lời hứa. */
const MAX_SUGGESTED_WORDS = 4;
/** Một vế ngắn còn nguyên cả chủ thể lẫn hành động có thể dàn trên hai hàng. */
const SHORT_CLAUSE_WORDS = 6;
/** Phần mở báo hiệu cú lật không phải là chủ thể của câu. */
const REVEAL_PREFIX = /^(?:NÀO NGỜ|BẤT NGỜ|KHÔNG AI NGỜ|KHÔNG NGỜ|CUỐI CÙNG|VỀ GIÀ)\s+/u;
/** Trần độ dài một vế để chữ còn đọc được ở ảnh rộng 160px. */
const SHORT_PAYOFF_CHARS = 13;
/** Cỡ dòng gọn còn đủ đọc ở ảnh danh sách YouTube. */
const MAX_CLAUSE_CHARS = 17;
/** Từ hạn định thay đổi người thực hiện hoặc ý nghĩa của hành động. */
const QUALIFIED_ACTION = /(?:^|\s)(?:KHÔNG|CHƯA|CHẲNG|ĐỪNG|BỊ|ĐƯỢC|PHẢI)(?=\s|$)/u;
/** Đơn vị đếm cần có danh từ đi kèm, ví dụ “3 căn nhà”. */
const TITLE_QUANTITY = /\d+(?:[.,]\d+)*(?:\s+(?:(?:ĐỨA|CĂN|CHIẾC|TỜ|CUỐN|MẢNH|MÓN|NGƯỜI)(?=\s)\s+)?\p{L}+)?/u;
/** Trạng ngữ hoặc mệnh đề phụ đứng sau một sự kiện hoàn chỉnh. */
const DEPENDENT_DETAIL = /\s+(?:DÙ|MẶC DÙ|MẶC CHO)\s+/u;
/** Cụm trở về dẫn đến hành động bị động riêng của vế sau. */
const RETURN_TO_CONSEQUENCE = /\s+VỀ\s+(?=BỊ\s)/u;
/** Một số đơn thuần chưa thể hiện hành động mà tiêu đề hứa. */
const QUANTITY_WITHOUT_PAYOFF = /^(?:SAU |TRƯỚC )?\d+(?:[.,]\d+)*\s+\p{L}+(?:\s+(?:SAU|TRƯỚC|RỒI))?$/u;
/** Phần chỉ vị trí sau hành động không thay thế động từ và đồ vật của cú lật. */
const LOCATION_SUFFIX = /\s+(?:CẠNH|BÊN CẠNH|GIỮA|PHÍA TRƯỚC|TRÊN BÀN|DƯỚI BÀN)\s+/u;
/** Đếm lời thoại có thật khi tiêu đề không nêu đại lượng của truyện. */
const QUOTED_QUESTION = "1 CÂU HỎI";
/** Nhãn của một câu thoại trần thuật. */
const QUOTED_LINE = "1 CÂU NÓI";

/** Tiêu đề cuối cùng và chữ AI gợi ý cho một phương án thumbnail. */
interface CaptionSource {
  /** Tiêu đề hiện hành sau chọn phương án phát hành. */
  title: string;
  /** Gợi ý chữ từ bước sinh metadata. */
  suggestedText: string;
  /** Bằng chứng chỉ do luồng audit bộ metadata hoàn chỉnh cấp. */
  publicationAudited?: boolean;
  /** Hồ sơ chương dùng định dạng chữ ngắn đã kiểm. */
  elderAudience?: boolean;
}

/** Chữ mới cho kênh tuổi già phải vừa một khối và đọc được ở cỡ thumbnail. */
export function elderThumbnailCaptionIssues(caption: string): string[] {
  const text = caption.normalize(UNICODE_FORM).trim();
  const issues = lifeThumbTextProblems(text);
  const invalidLettering = text.length > LIFE_THUMB_MAX_CHARS || text !== text.toUpperCase() || LIFE_CAPTION_FRAGMENT.test(text);
  if (invalidLettering) {
    issues.push(`Chữ thumbnail cần một khối IN HOA, tối đa ${LIFE_THUMB_MAX_CHARS} ký tự.`);
  }

  return issues;
}

/** Các ảnh đã xuất có thể dùng định dạng câu dài cũ hoặc chữ ngắn tuổi già. */
export function storedElderCaptionIssues(caption: string): string[] {
  if (!elderThumbnailCaptionIssues(caption).length) {
    return [];
  }

  const issues = lifeThumbnailCaptionIssues(caption);

  return issues;
}

/** Kiểm ràng buộc câu trước audit ngữ nghĩa; không chứng nhận nội dung đúng truyện. */
export function lifeThumbnailCaptionIssues(caption: string): string[] {
  const sentence = caption.normalize(UNICODE_FORM).trim().toUpperCase();
  const words = sentence.split(/\s+/u).filter(Boolean);
  const maxWords = LIFE_CAPTION_LIMITS.maxRows * LIFE_CAPTION_LIMITS.maxWordsPerLine;
  const issues: string[] = [];
  const invalidLength = words.length < LIFE_CAPTION_LIMITS.minWords || words.length > maxWords;
  if (invalidLength) {
    issues.push(`Câu thumbnail cần ${LIFE_CAPTION_LIMITS.minWords}–${maxWords} chữ để dàn 2–3 dòng.`);
  }

  if (LIFE_CAPTION_FRAGMENT.test(sentence)) {
    issues.push("Câu thumbnail phải liền nghĩa, không chia cụm bằng dấu / hoặc lược mất chữ.");
  }

  const lines = wrapTitleCaption(sentence);
  const exceedsMobileWidth = lines.some(line => line.length > LIFE_CAPTION_LIMITS.maxCharsPerLine);
  const exceedsWordLimit = lines.some(line => line.split(/\s+/u).length > LIFE_CAPTION_LIMITS.maxWordsPerLine);
  const needsRewrite = exceedsMobileWidth || exceedsWordLimit;
  if (needsRewrite) {
    issues.push(`Viết lại câu thumbnail để mỗi dòng có tối đa ${LIFE_CAPTION_LIMITS.maxWordsPerLine} chữ và ${LIFE_CAPTION_LIMITS.maxCharsPerLine} ký tự.`);
  }

  return issues;
}

/** Giữ nguyên câu đã audit; chỉ chia ở khoảng trắng, không trích tiêu đề hay cắt chữ. */
export function auditedLifeThumbnailCaption(caption: string): string[] {
  const issues = lifeThumbnailCaptionIssues(caption);
  if (issues.length) {
    const message = issues.join(" ");
    throw new Error(message);
  }

  const sentence = caption.normalize(UNICODE_FORM).trim().toUpperCase();
  const lines = wrapTitleCaption(sentence);

  return lines;
}

/** Chia vế dài thành dòng cân đối và giữ nguyên đơn vị của con số. */
function wrapTitleCaption(caption: string): string[] {
  const protectedQuantity = caption.replace(QUANTITY, `$1${WORD_JOINER}$2`);
  const lines = splitHookLines(protectedQuantity).map(line => line.replaceAll(WORD_JOINER, " "));
  if (lines.length === 1 && caption.includes(" ")) {
    const words = caption.split(/\s+/u);
    const middle = Math.ceil(words.length / 2);
    const first = words.slice(0, middle).join(" ");
    const last = words.slice(middle).join(" ");

    return [first, last];
  }

  return lines;
}

/** Lấy cụm đã xuất hiện liền từ trong tiêu đề, kể cả phủ định thuộc vế đó. */
function titlePayoff(clauses: readonly string[], suggestion: string) {
  const suggested = suggestion.trim().toUpperCase().normalize(UNICODE_FORM);
  const wordCount = suggested.split(/\s+/u).length;
  const fitsTwoLines = wordCount >= 2 && wordCount <= MAX_SUGGESTED_WORDS;
  const hasShortSuggestion = fitsTwoLines && !QUANTITY_WITHOUT_PAYOFF.test(suggested);
  const match = hasShortSuggestion && clauses.find(clause => ` ${clause} `.includes(` ${suggested} `));
  const closingClause = clauses.at(-1) ?? "";
  const clause = match || closingClause;
  const [mainClause] = clause.replace(REVEAL_PREFIX, "").split(DEPENDENT_DETAIL);
  const event = CONDITIONAL.test(mainClause) ? mainClause : mainClause.split(EVENT_BOUNDARY).at(-1) ?? mainClause;
  const [action] = event.replace(FINAL_POSITION, "").split(LOCATION_SUFFIX);
  const alternatives = action.split(RETURN_TO_CONSEQUENCE);
  const selected = match && alternatives.find(part => ` ${part} `.includes(` ${suggested} `));
  const ending = alternatives.at(-1) ?? action;
  const consequence = selected || ending;
  const qualified = QUALIFIED_ACTION.test(consequence);
  const isInteriorSuggestion = match && (!consequence.endsWith(suggested) || alternatives.length > 1);
  const needsWholeClause = qualified || CONDITIONAL.test(consequence);
  const mayUseSuggestion = isInteriorSuggestion && !needsWholeClause;
  const text = mayUseSuggestion ? suggested : consequence;

  return { text, isSuggested: Boolean(match) };
}

/** Một vế ngắn nằm trên một dòng; vế dài hơn được chia đôi ở ranh giới từ. */
function compactPayoffLines(text: string): string[] {
  if (text.length <= SHORT_PAYOFF_CHARS) {
    return [text];
  }

  const words = text.split(/\s+/u);
  const subject = words.slice(0, -2).join(" ");
  const shortFinalAction = words.length === SHORT_CLAUSE_WORDS && subject.length <= MAX_CLAUSE_CHARS;
  const middle = shortFinalAction ? words.length - 2 : Math.ceil(words.length / 2);
  const first = words.slice(0, middle).join(" ");
  const last = words.slice(middle).join(" ");

  return [first, last];
}

/** Dồn theo ranh giới từ khi phép chia cân đối vẫn để dòng quá dài ở kích thước di động. */
function fitMobileLines(lines: string[], maxRows: number): string[] {
  if (lines.every(line => line.length <= MOBILE_LINE_CHARS)) {
    return lines;
  }

  const text = lines.join(" ").replace(QUANTITY, `$1${WORD_JOINER}$2`);
  const words = text.split(/\s+/u);
  const fitted: string[] = [];
  while (words.length && fitted.length < maxRows) {
    const isFinalRow = fitted.length === maxRows - 1;
    const hasOverflow = words.join(" ").length > MOBILE_LINE_CHARS;
    const truncated = isFinalRow && hasOverflow;
    const width = truncated ? MOBILE_LINE_CHARS - 1 : MOBILE_LINE_CHARS;
    const firstOutside = words.findIndex((_, index) => words.slice(0, index + 1).join(" ").length > width);
    const count = firstOutside < 0 ? words.length : Math.max(1, firstOutside);
    const row = words.splice(0, count).join(" ");
    const oversizedWord = row.length > MOBILE_LINE_CHARS;
    const shortened = truncated || oversizedWord;
    const visible = shortened ? row.slice(0, MOBILE_LINE_CHARS - 1) + "…" : row;
    fitted.push(visible);
  }

  return fitted.map(row => row.replaceAll(WORD_JOINER, " "));
}

/** Đếm câu được trích ngay trên ảnh, giữ nguyên câu ngắn và giữ từ phủ định khi rút câu dài. */
function quoteCaption(quote: string): string[] {
  const count = quote.endsWith("?") ? QUOTED_QUESTION : QUOTED_LINE;
  const spoken = fitMobileLines(compactPayoffLines(quote), MAX_LINES - 1);

  return [count, ...spoken];
}

/** Số lấy từ tiêu đề; hành động lấy từ nguyên vế, giữ cả từ phủ định. */
export function lifeThumbnailCaption({ title, suggestedText, publicationAudited, elderAudience }: CaptionSource): string[] {
  const compactElderCaption = publicationAudited && elderAudience && !elderThumbnailCaptionIssues(suggestedText).length;
  if (compactElderCaption) {
    return [suggestedText.trim()];
  }

  if (publicationAudited) {
    const lines = auditedLifeThumbnailCaption(suggestedText);

    return lines;
  }

  const headline = title.normalize(UNICODE_FORM).trim().toUpperCase();
  const quantity = headline.match(TITLE_QUANTITY)?.[0];
  const quote = headline.match(/["“]([^"”]+)["”]/u)?.[1]?.trim();
  if (quote && !quantity) {
    return quoteCaption(quote);
  }

  const joinedCondition = headline.replace(/,\s*(?=THÌ\s)/gu, " ");
  const clauses = joinedCondition.split(TITLE_CLAUSE_BREAK).map(clause => clause.replace(/["“”!?]/gu, " ").trim()).filter(Boolean);
  const payoff = titlePayoff(clauses, suggestedText);
  const fitExistingLines = clauses.length > 1 && clauses.length <= MAX_LINES && clauses.every(clause => clause.length <= MAX_CLAUSE_CHARS);
  if (fitExistingLines && !payoff.isSuggested) {
    return clauses;
  }

  const needsCondensing = headline.length > LARGE_TYPE_LINE_CHARS || payoff.isSuggested;
  const anchorQuantity = needsCondensing && quantity && !payoff.text.includes(quantity);
  const excerpt = needsCondensing ? payoff.text : headline;
  const payoffLines = anchorQuantity ? compactPayoffLines(excerpt) : wrapTitleCaption(excerpt);
  const availableRows = anchorQuantity ? MAX_LINES - 1 : MAX_LINES;
  const bounded = fitMobileLines(payoffLines, availableRows);
  const lostQuantity = quantity && !/\d/u.test(bounded.join(" "));
  const needsAnchor = quantity && (anchorQuantity || lostQuantity);
  const withAnchor = needsAnchor ? fitMobileLines(compactPayoffLines(excerpt), MAX_LINES - 1) : bounded;
  const lines = needsAnchor ? [quantity, ...withAnchor] : bounded;

  return lines;
}
