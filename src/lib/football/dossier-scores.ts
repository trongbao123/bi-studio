const DASH = String.raw`[-\u2010-\u2015\u2212]`;
const SCORE = new RegExp(String.raw`(?<![\p{L}\p{N}.]|${DASH})(\d{1,2})(\s?${DASH}\s?|:)(\d{1,2})(?![\p{L}\p{N}]|${DASH}|\.\d)`, "gu");
const WITH_SCORE = new RegExp(String.raw`\s+với (?:tổng )?(?:tỷ|tỉ) số\s+\d{1,2}\s?${DASH}\s?\d{1,2}(?!\p{N}|${DASH})`, "giu");
const UNIT_AFTER =
  /^\s*(?:%|(?:năm|tháng|ngày|tuần|giờ|phút|tuổi|người|triệu|tỷ|tỉ|tân binh|cầu thủ|vị trí|bản hợp đồng|tiền đạo|tiền vệ|hậu vệ|mùa|lần|players?|years?|months?|weeks?|days?|hours?|minutes?)(?![\p{L}\p{N}])(?!\s*\d))/iu;
const MATCH_COUNT_AFTER = /^\s*trận(?!\p{L})/iu;
const DATE_BEFORE = /(?:ngày|tối|sáng|chiều|đêm|trưa)\s+$/iu;
const SCORE_VERB = /(?:thắng|thua|hòa|hoà|dẫn|gỡ|tỷ số|tỉ số|luân lưu|won|wins?|beats?|lost|loses?|draw|drew|penalties)(?!\p{L})[^\d.!?]{0,30}$/iu;
const WORD_SCORE =
  /((?:thắng|thua|hòa|hoà|dẫn|tỷ số|tỉ số)(?!\p{L})[^.!?]{0,30}?)(?<!cả|mỗi|nhiều|suốt)\s(?:một|hai|ba|bốn|năm|sáu|bảy|tám) không(?!\p{L}|\s+(?:thua|hòa|hoà|cần|để)(?!\p{L}))/giu;
const CLEAN_SHEET_WORDS = /\s(?:một|hai|ba|bốn|năm|sáu|bảy|\d{1,2}) bàn không(?: gỡ)?(?!\p{L})/giu;
const ENGLISH_WORD_SCORE = /(?<![\p{L}-])(?:one|two|three|four|five|six)-(?:nil|zero|one|two|three|four)(?![\p{L}-])/giu;
const KEPT_GOAL_VI = "bàn thắng";
const KEPT_GOAL_EN = "goal";
const ONLY_GOAL_VI = /bàn thắng duy nhất/giu;
const ONLY_GOAL_EN = /\b(?:lone|only|solitary) goal\b/gi;
const SCORER_MINUTES = /\s?\([^()]{0,80}?\p{Lu}[\p{L}'’.-]*\s\d{1,3}(?=\s*[,;)'’+])[^()]{0,80}\)/gu;

interface ScoreCandidate {
  left: string;
  right: string;
  mark: string;
  before: string;
  after: string;
}

function isScore({ left, right, mark, before, after }: ScoreCandidate): boolean {
  const clock = mark === ":" && (left.length > 1 || right.length > 1);
  const matchRange = Number(right) > Number(left) && MATCH_COUNT_AFTER.test(after);
  const otherQuantity = clock || matchRange;
  if (otherQuantity || DATE_BEFORE.test(before)) {
    return false;
  }
  if (SCORE_VERB.test(before)) {
    return true;
  }

  const dateOrRange = left.length === 2 && right.length === 2;

  return !dateOrRange && !UNIT_AFTER.test(after);
}

function stripNumericScores(text: string): string {
  return text.replace(SCORE, (match, left: string, separator: string, right: string, offset: number) => {
    const before = text.slice(0, offset);
    const after = text.slice(offset + match.length);
    const mark = separator.trim();
    if (!isScore({ left, right, mark, before, after })) {
      return match;
    }

    const betweenNames = /\p{Lu}[\p{L}.]*\s$/u.test(before) && /^\s\p{Lu}/u.test(after);

    return betweenNames ? "–" : "";
  });
}

/**
 * Gỡ tỉ số (số, chữ, phút ghi bàn) khỏi chữ của báo, để tỉ số trong hồ sơ chỉ đến từ FPL.
 *
 * @remarks Không đuổi theo dạng chữ hiếm và không gỡ tỉ số trong đường dẫn; chốt cuối nằm ở bước soát kịch bản.
 */
export function stripScores(text: string): string {
  const unannounced = text.replace(WITH_SCORE, "");
  const numberless = stripNumericScores(unannounced);
  const wordless = numberless.replace(WORD_SCORE, "$1").replace(CLEAN_SHEET_WORDS, "").replace(ENGLISH_WORD_SCORE, "");
  const vague = wordless.replace(ONLY_GOAL_VI, KEPT_GOAL_VI).replace(ONLY_GOAL_EN, KEPT_GOAL_EN).replace(SCORER_MINUTES, "");
  const tidied = vague.replace(/\(\s*\)/g, "").replace(/\s+/g, " ").replace(/ (?=[,.;:!?])/g, "");

  return tidied.trim();
}
