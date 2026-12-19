import {
  INSIGHT_ELLIPSIS, INSIGHT_MARKDOWN_LEAD_PATTERN, INSIGHT_MAX_LENGTH, INSIGHT_PREFIX_PATTERN, INSIGHT_SENTENCE_PATTERN, INSIGHT_TRAILING_PUNCTUATION_PATTERN, INSIGHT_WORD_REPLACEMENTS,
} from "./constants/insight-sentence.constant";

/**
 * Viết hoa chữ cái đầu của câu.
 * @param text - câu
 * @returns câu có chữ đầu viết hoa
 */
function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Cắt câu dài ở dấu phẩy hoặc khoảng trắng gần nhất trong giới hạn rồi thêm dấu ….
 * @param sentence - câu đã lấy
 * @returns câu không dài quá giới hạn
 */
function truncateSentence(sentence: string): string {
  if (sentence.length <= INSIGHT_MAX_LENGTH) {
    return sentence;
  }

  const head = sentence.slice(0, INSIGHT_MAX_LENGTH);
  const cutAt = Math.max(head.lastIndexOf(","), head.lastIndexOf(" "));
  const kept = cutAt > 0 ? head.slice(0, cutAt) : head;

  const trimmed = kept.replace(INSIGHT_TRAILING_PUNCTUATION_PATTERN, "");

  return `${trimmed}${INSIGHT_ELLIPSIS}`;
}

/**
 * Thay thuật ngữ kỹ thuật bằng lời thường.
 * @param text - câu
 * @returns câu đã thay chữ
 */
function plainWords(text: string): string {
  return INSIGHT_WORD_REPLACEMENTS.reduce((current, [pattern, replacement]) => current.replace(pattern, replacement), text);
}

/**
 * Rút báo cáo AI của một video thành MỘT câu lời thường cho dòng bảng: bỏ tiền tố "Video #… (kênh …)", lấy câu đầu có nghĩa,
 * thay "CTR" bằng "tỉ lệ bấm xem", cắt khi quá dài.
 * @param report - báo cáo đầy đủ; null khi chưa có
 * @returns một câu; null khi báo cáo trống
 */
export function toInsightSentence(report: string | null): string | null {
  const withoutPrefix = (report ?? "").replace(INSIGHT_PREFIX_PATTERN, "").replace(INSIGHT_MARKDOWN_LEAD_PATTERN, "");
  const firstLine = withoutPrefix.split(/\r?\n/).find((line) => line.trim() !== "")?.trim() ?? "";
  if (firstLine === "") {
    return null;
  }

  const sentence = INSIGHT_SENTENCE_PATTERN.exec(firstLine)?.[1] ?? firstLine;
  const sentenceInPlainWords = capitalizeFirst(plainWords(sentence));

  return truncateSentence(sentenceInPlainWords);
}
