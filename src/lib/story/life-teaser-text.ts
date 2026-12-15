import { UNICODE_FORM } from "./life-promise";

/** Một câu (hoặc phần cuối không dấu) trong một dòng, kể cả dấu đóng ngoặc ngay sau dấu kết câu. */
const SENTENCE_PATTERN = /[^.!?…\n]*[.!?…]+["”']?|[^.!?…\n]+/gu;

/** Ký tự không phải chữ/số/khoảng trắng. */
const NON_WORD_CHARS = /[^\p{L}\p{N}\s]/gu;

/** Chữ thường, bỏ dấu câu, một khoảng trắng giữa các từ (giữ dấu tiếng Việt). */
export function normalizeText(text: string): string {
  const lowered = text.normalize(UNICODE_FORM).toLowerCase();
  const letters = lowered.replace(NON_WORD_CHARS, " ");
  const collapsed = letters.replace(/\s+/g, " ").trim();

  return collapsed;
}

/** Các từ của văn bản đã chuẩn hoá. */
export function normalizedWords(text: string): string[] {
  const words = normalizeText(text).split(" ").filter(Boolean);

  return words;
}

/** Tập cụm `n` từ liên tiếp của văn bản đã chuẩn hoá. */
export function wordNgrams(text: string, n: number): Set<string> {
  const words = normalizedWords(text);
  const grams = new Set<string>();
  for (let start = 0; start + n <= words.length; start++) {
    const gram = words.slice(start, start + n).join(" ");
    grams.add(gram);
  }

  return grams;
}

/** Văn bản (đã chuẩn hoá) có chứa nguyên cụm `term` theo ranh giới từ. */
export function containsTerm(normalizedText: string, term: string): boolean {
  const padded = ` ${normalizedText} `;
  const paddedTerm = ` ${normalizeText(term)} `;

  return padded.includes(paddedTerm);
}

/** Số cụm trong `terms` xuất hiện trong văn bản. */
export function termHits(text: string, terms: readonly string[]): number {
  const normalized = normalizeText(text);
  const hits = terms.filter((term) => containsTerm(normalized, term));

  return hits.length;
}

/** Các câu của văn bản (kể cả phần cuối không có dấu kết câu). */
export function sentencesOf(text: string): string[] {
  const sentences = [...text.matchAll(SENTENCE_PATTERN)].map((match) => match[0].trim());
  const nonEmpty = sentences.filter(Boolean);

  return nonEmpty;
}

/** Số đếm thường được viết bằng chữ để người đọc ngắt nhịp tự nhiên. */
const SPOKEN_DIGITS: Readonly<Record<string, number>> = {
  không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9,
};

/** Số hàng chục đứng trước đơn vị. Từ đơn như "năm tháng" và "một ngày" còn mang nghĩa phiếm chỉ. */
const SPOKEN_QUANTITY = /(?<!\p{L})(?:(?:(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín) mươi|mười)(?: (?:một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín))?)(?=\s+(?:tuổi|năm|tháng|tuần|ngày|giờ|phút|tiếng|tỷ|tỉ|triệu|nghìn|ngàn|đồng|lần|km|mét)(?!\p{L}))/giu;

/** Tuổi và giờ có đơn vị đo rõ; "tiếng" được cổng đồng hồ đối chiếu thêm với ngữ cảnh đếm ngược. */
const SPOKEN_AGE_OR_CLOCK = /(?<!\p{L})(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín)(?=\s+(?:tuổi|giờ|phút|tiếng)(?!\p{L}))/giu;

/** Giá trị của hàng chục trong số viết bằng chữ. */
const DECIMAL_BASE = 10;

/** Đọc số đã khớp SPOKEN_QUANTITY, trong đó hàng đơn vị có thể vắng mặt. */
function decimalQuantity(quantity: string): string {
  const words = quantity.split(" ");
  const firstWordIsTen = words[0] === "mười";
  const tens = firstWordIsTen ? 1 : SPOKEN_DIGITS[words[0]];
  if (words.length === 1 && !firstWordIsTen) {
    return String(tens);
  }

  const last = words.at(-1) ?? "";
  const units = SPOKEN_DIGITS[last] ?? 0;
  const count = tens * DECIMAL_BASE + units;

  return String(count);
}

/** Quy số đếm về chữ số khi nó đi cùng đơn vị đo. */
export function normalizeSpokenQuantities(text: string): string {
  const tens = text.toLowerCase().replace(SPOKEN_QUANTITY, decimalQuantity);
  const quantities = tens.replace(SPOKEN_AGE_OR_CLOCK, decimalQuantity);

  return quantities;
}
