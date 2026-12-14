// Thumbnail chuyện đời (audit 1/12/2026): cả 6 ảnh cùng một khuôn mặt buồn bên trái, chữ 3–6 từ quá dài, đôi khi ảnh nói ngược truyện
// (mặt như kẻ trộm trong khi người đó trả ví). Giờ 3 phương án khác bố cục; MỘT khối chữ 2–4 từ, ≤ 16 ký tự, không lặp ý tiêu đề
// (#10013 có 3 khối chữ, trái luật; chủ kênh chốt 12/12/2026: 2–3 từ to bên phải, mặt bên trái).
import type { ThumbId } from "@/../pipeline/thumb-plan";

export const LIFE_THUMB_MIN_WORDS = 2;
export const LIFE_THUMB_MAX_WORDS = 4;
export const LIFE_THUMB_MAX_CHARS = 16;
/** Chữ thumbnail bị coi là lặp tiêu đề khi có ít nhất ngần này từ chung và đạt tỉ lệ dưới đây. */
const REPEAT_MIN_SHARED = 2;
const REPEAT_MIN_RATIO = 0.6;
/** Từ ngắn hơn ngần này ký tự (của, mẹ, và…) không tính khi so lặp ý. */
const REPEAT_MIN_WORD_CHARS = 3;

/** Luật chữ thumbnail chuyện đời — mô tả trừu tượng, KHÔNG ví dụ nguyên văn (AI hay chép). */
export const LIFE_THUMB_TEXT_RULE =
  `MỘT khối chữ duy nhất, 2–3 từ IN HOA (tối đa ${LIFE_THUMB_MAX_WORDS} từ), tối đa ${LIFE_THUMB_MAX_CHARS} ký tự, đặt to bên phải, mặt người bên trái: vai vế CHỈ lấy từ cặp vai có trong tiêu đề video (không thêm vai ngoài tiêu đề: tiêu đề vợ–chồng thì không viết MẸ…) + hành động phũ, hoặc vai vế + một con số; ` +
  "người lướt đọc 1 giây là hiểu ai làm gì ai (thumbnail CTR cao nhất của kênh: 3 từ nêu đúng cặp quan hệ + hành động, hai nhân vật đối đầu cùng thấy rõ mặt). Chữ vàng/trắng cỡ lớn trên nền tối, một màu chủ đạo, tối đa 2 nhân vật trong khung, mặt người trung niên/lớn tuổi rõ cảm xúc; không nhồi thêm nhãn phụ, khối chữ thứ hai hay mũi tên. KHÔNG lặp nguyên văn ý chính của tiêu đề (tiêu đề đã nói gì thì chữ thumbnail nói mặt khác của chuyện), " +
  "KHÔNG hình ảnh ẩn dụ văn vẻ, KHÔNG tên nhân vật, KHÔNG nói kết quả, và phải đúng với truyện (đừng gán tội / hành động trái với diễn biến thật)";

/** Chỗ đặt chữ của cả 3 phương án chuyện đời: chữ to bên phải, mặt người bên trái (khác kênh tu tiên — phương án a để chữ dưới). */
export const LIFE_THUMB_LAYOUT: Record<ThumbId, "right" | "bottom"> = { a: "right", b: "right", c: "right" };

/** Gợi ý khung hình của từng phương án chuyện đời, nối sau prompt AI viết. */
export const LIFE_THUMB_STYLE: Record<ThumbId, string> = {
  a: "the story's main turning-point moment: the main character's face clearly readable and emotional at the decisive event, the story's key object or the other main character in frame, real setting of THIS story, figures on the LEFT 60% of the frame, darker simpler RIGHT 40% for text, realistic cinematic photo, high contrast",
  b: "close-up of the main character's face filling about 50% of the frame, looking straight into the camera, holding the story's key object which is lit up clearly, strong emotion, face on the LEFT, darker simpler RIGHT 40% for text, realistic cinematic photo, high contrast",
  c: "the TWO main characters of the story facing each other or embracing in the story's real setting, both faces readable and emotional, both on the LEFT 60% of the frame, darker simpler RIGHT 40% for text, realistic cinematic photo, high contrast",
};

/** Luật chọn nhân vật cho 3 prompt ảnh — chặn AI bịa người không có trong truyện (#10013: ông già, đám đông hàng xóm). */
export const LIFE_THUMB_CAST_RULE =
  "Trước khi viết 3 prompt ảnh, liệt kê nhân vật CÓ trong truyện (vai + ngoại hình tiếng Anh: tuổi, mặt, tóc, quần áo) rút từ dàn ý và truyện, kèm đồ vật then chốt và bối cảnh thật. " +
  "Prompt ảnh CHỈ được dùng nhân vật trong danh sách; CẤM thêm nhân vật mới (hàng xóm, đám đông, ông già, người lạ…) nếu truyện không có. " +
  "Mỗi prompt nêu rõ AI xuất hiện, đồ vật then chốt và bối cảnh thật của truyện. " +
  "A = khoảnh khắc biến cố chính, nhân vật chính rõ mặt; B = cận mặt cảm xúc cầm đồ vật then chốt; C = hai nhân vật chính đối diện hoặc ôm nhau ở bối cảnh truyện. " +
  "Chữ thumbnail của 3 phương án có thể khác nhau, đều đúng sự thật truyện, gợi tò mò, không lặp nguyên tiêu đề; mọi con số phải khớp tiêu đề/dàn ý.";

/** Mô tả mỗi phương án cho schema meta (tiếng Anh, cho model ảnh). */
export const LIFE_THUMB_CAST_FIELD =
  "English: list of characters that really exist in THIS story (role + age, face, hair, clothes), the key object, and the real setting; the 3 image prompts may use ONLY these characters";
export const LIFE_THUMB_PROMPT_A =
  "English image prompt, thumbnail A (main turning point): the story's decisive moment with the main character's face clearly visible and emotional, the key object or other main character in frame, in the story's real setting; ONLY characters from the cast list, no invented people";
export const LIFE_THUMB_PROMPT_B =
  "English image prompt, thumbnail B: close-up of the main character's face (~50% of the frame) looking straight at the camera, holding the story's KEY OBJECT which is clearly lit, strong emotion, face on the LEFT half, darker simpler RIGHT 40% for text; ONLY characters from the cast list";
export const LIFE_THUMB_PROMPT_C =
  "English image prompt, thumbnail C: the TWO main characters of the story facing each other or embracing in the story's real setting, both faces readable and emotional, on the LEFT 60%, darker simpler RIGHT 40% for text; ONLY characters from the cast list";

const normalizeWords = (text: string) =>
  text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Dấu ngăn khối chữ: xuống dòng, gạch đứng, chấm phẩy. */
const BLOCK_SEPARATOR = /[\r\n|;]+/;

/** Khối chữ đầu tiên không rỗng. */
const firstBlock = (text: string) => text.split(BLOCK_SEPARATOR).map((block) => block.trim()).find(Boolean) ?? "";

/** Ép chữ thumbnail về luật: một khối chữ (khối đầu), IN HOA, tối đa 4 từ và 16 ký tự (bỏ bớt từ cuối). Một từ dài hơn 16 ký tự giữ nguyên. */
export function clampLifeThumbText(text: string): string {
  const words = firstBlock(text).toUpperCase().replace(/["“”'.]/g, "").split(/\s+/).filter(Boolean).slice(0, LIFE_THUMB_MAX_WORDS);
  while (words.length > 1 && words.join(" ").length > LIFE_THUMB_MAX_CHARS) words.pop();
  return words.join(" ");
}

/** Lỗi của chữ thumbnail so với luật một khối 2–4 từ. Rỗng = đạt. */
export function lifeThumbTextProblems(text: string): string[] {
  const problems: string[] = [];
  const blocks = text.split(BLOCK_SEPARATOR).filter((block) => block.trim());
  if (blocks.length > 1) problems.push("nhiều hơn 1 khối chữ");
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount < LIFE_THUMB_MIN_WORDS) problems.push(`ít hơn ${LIFE_THUMB_MIN_WORDS} từ`);
  if (wordCount > LIFE_THUMB_MAX_WORDS) problems.push(`quá ${LIFE_THUMB_MAX_WORDS} từ`);
  return problems;
}

/** Chữ thumbnail lặp ý tiêu đề: từ ≥ 3 ký tự của chữ nằm trong tiêu đề từ 60% trở lên (và có ≥ 2 từ như vậy). */
export function thumbRepeatsTitle(thumbText: string, title: string): boolean {
  const own = normalizeWords(thumbText).filter((w) => w.length >= REPEAT_MIN_WORD_CHARS);
  const inTitle = new Set(normalizeWords(title));
  const shared = own.filter((w) => inTitle.has(w));
  return shared.length >= REPEAT_MIN_SHARED && shared.length / own.length >= REPEAT_MIN_RATIO;
}

/** Các prompt thumbnail trong meta AI (b là bản gốc, a/c có thể thiếu ở meta cũ). */
export type LifeThumbMeta = { thumbnailPrompt: string; thumbnailPromptConfront?: string; thumbnailPromptReversal?: string };

/** Prompt 3 phương án từ meta AI; thiếu phương án nào thì dùng prompt chính (b) — LIFE_THUMB_STYLE vẫn làm ba khung hình khác nhau. */
export function lifeThumbPrompts(m: LifeThumbMeta): Record<ThumbId, string> {
  return { a: m.thumbnailPromptConfront || m.thumbnailPrompt, b: m.thumbnailPrompt, c: m.thumbnailPromptReversal || m.thumbnailPrompt };
}

const NUMBER_PATTERN = /\d+/g;

const numbersIn = (text: string) => text.match(NUMBER_PATTERN) ?? [];

/** Nguồn sự thật để đối chiếu con số trên thumbnail: tiêu đề video, tiêu đề + dàn ý chương. */
export type LifeThumbFacts = { title: string; chapterTitle: string; outline: string };

/** Các con số trong chữ thumbnail KHÔNG xuất hiện ở tiêu đề video / tiêu đề chương / dàn ý. */
export function unknownThumbNumbers(text: string, facts: LifeThumbFacts): string[] {
  const known = new Set([facts.title, facts.chapterTitle, facts.outline].flatMap(numbersIn));
  return numbersIn(text).filter((n) => !known.has(n));
}

/** Đơn vị đi liền sau số ("21 năm", "60 tuổi") — bỏ cùng số sai để chữ không còn dính đơn vị mồ côi. */
const UNIT_AFTER_NUMBER = "năm|tuổi|tháng|ngày|giờ|phút|giây|lần|đồng|triệu|nghìn|ngàn|tỷ|tỉ|người|đứa|con|cái|mẹ|cha|bà|ông";

/**
 * Sửa số sai trong chữ thumbnail: BỎ số sai (kèm đơn vị đi liền sau) — không thay bằng số khác vì số tiêu đề không cùng đại lượng
 * (vd "21 năm" ≠ "60 tuổi"). Chữ không có số sai giữ nguyên.
 */
export function fixThumbNumbers(text: string, facts: LifeThumbFacts): string {
  const bad = new Set(unknownThumbNumbers(text, facts));
  if (!bad.size) return text;
  const withUnit = new RegExp(`\\d+(?:\\s+(?:${UNIT_AFTER_NUMBER})(?![\\p{L}]))?`, "giu");
  return text.replace(withUnit, (token) => (bad.has(token.match(/\d+/)?.[0] ?? "") ? "" : token)).replace(/\s+/g, " ").trim();
}

/** Chữ thumbnail từng phương án: thiếu chữ riêng thì dùng chữ chính; luôn ép về luật độ dài. */
export type LifeThumbTextMeta = { thumbnailText: string; thumbnailTextConfront?: string; thumbnailTextReversal?: string };

/**
 * Chữ từng phương án sau khi ép về một khối ≤ 4 từ. Phương án vi phạm luật (vd một từ) bị loại: dùng chữ hợp lệ của phương án chính,
 * không có thì của phương án hợp lệ đầu tiên; không phương án nào hợp lệ thì giữ chữ đã ép.
 */
export function lifeThumbTexts(m: LifeThumbTextMeta): Record<ThumbId, string> {
  const clamped: Record<ThumbId, string> = {
    a: clampLifeThumbText(m.thumbnailTextConfront || m.thumbnailText),
    b: clampLifeThumbText(m.thumbnailText),
    c: clampLifeThumbText(m.thumbnailTextReversal || m.thumbnailText),
  };
  const fallback = [clamped.b, clamped.a, clamped.c].find((text) => !lifeThumbTextProblems(text).length);
  const pick = (text: string) => (lifeThumbTextProblems(text).length && fallback ? fallback : text);
  return { a: pick(clamped.a), b: pick(clamped.b), c: pick(clamped.c) };
}

/** Mọi chữ thumbnail của meta đã khớp số với tiêu đề/dàn ý chưa. */
export function thumbNumbersOk(m: LifeThumbTextMeta, facts: LifeThumbFacts): boolean {
  return Object.values(lifeThumbTexts(m)).every((t) => unknownThumbNumbers(t, facts).length === 0);
}

/** Sửa số sai ở cả 3 chữ thumbnail của meta. */
export function fixMetaThumbNumbers<T extends LifeThumbTextMeta>(m: T, facts: LifeThumbFacts): T {
  return {
    ...m,
    thumbnailText: fixThumbNumbers(m.thumbnailText, facts),
    ...(m.thumbnailTextConfront ? { thumbnailTextConfront: fixThumbNumbers(m.thumbnailTextConfront, facts) } : {}),
    ...(m.thumbnailTextReversal ? { thumbnailTextReversal: fixThumbNumbers(m.thumbnailTextReversal, facts) } : {}),
  };
}

/** Đầu vào prompt thumbnail chuyện đời. */
export type LifeThumbRequestInput = {
  /** Tên kênh. */
  channel: string;
  /** Tiêu đề video đã khoá. */
  videoTitle: string;
  /** Tiêu đề chương. */
  chapterTitle: string;
  /** Dàn ý (nguồn sự thật). */
  outline: string;
  /** Tóm tắt truyện. */
  summary: string;
  /** Nội dung truyện (chỉ 6000 ký tự đầu được đưa vào prompt). */
  content: string;
  /** Ngoại hình nhân vật chính (tiếng Anh) để giữ nhất quán. */
  characterLook?: string;
  /** Luật chữ thumbnail. */
  textRule: string;
  /** Khối "LỜI HỨA ĐÃ KHOÁ" (`lifePromiseBlock`) để chữ thumbnail cùng lời hứa với tiêu đề. */
  promiseBlock?: string;
};

/** Prompt gửi AI cho lệnh lifethumbs: chương + tiêu đề video + ngoại hình nhân vật chính + lời hứa khoá; luật nhân vật/chữ ở LIFE_THUMB_CAST_RULE. */
export function lifeThumbRequest(o: LifeThumbRequestInput) {
  const system = "Bạn là chuyên gia thumbnail YouTube kênh truyện audio chuyện đời Việt Nam, tối ưu tỉ lệ bấm nhưng TRUNG THÀNH với truyện: không bịa nhân vật, không bịa con số.";
  const lookLine = o.characterLook ? `Ngoại hình nhân vật chính (nếu có): ${o.characterLook}\n` : "";
  const promiseSection = o.promiseBlock ? `${o.promiseBlock}\n\n` : "";
  const prompt = `Kênh: ${o.channel}
Tiêu đề video: ${o.videoTitle}
Truyện: ${o.chapterTitle}
${lookLine}${promiseSection}
Dàn ý (nguồn sự thật):
${o.outline}

Tóm tắt:
${o.summary}

Trích đoạn truyện:
${o.content.slice(0, 6000)}

Luật chữ thumbnail: ${o.textRule}

${LIFE_THUMB_CAST_RULE}

Viết chữ thumbnail cho 3 phương án và 3 prompt ảnh.`;

  return { system, prompt };
}
