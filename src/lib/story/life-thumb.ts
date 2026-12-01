// Thumbnail chuyện đời (audit 1/12/2026): cả 6 ảnh cùng một khuôn mặt buồn bên trái, chữ 3–6 từ quá dài, đôi khi ảnh nói ngược truyện
// (mặt như kẻ trộm trong khi người đó trả ví). Giờ 3 phương án khác bố cục; chữ 2–4 từ, ≤ 16 ký tự, không lặp ý tiêu đề.
import type { ThumbId } from "@/../pipeline/thumb-plan";

export const LIFE_THUMB_MAX_WORDS = 4;
export const LIFE_THUMB_MAX_CHARS = 16;
/** Chữ thumbnail bị coi là lặp tiêu đề khi có ít nhất ngần này từ chung và đạt tỉ lệ dưới đây. */
const REPEAT_MIN_SHARED = 2;
const REPEAT_MIN_RATIO = 0.6;
/** Từ ngắn hơn ngần này ký tự (của, mẹ, và…) không tính khi so lặp ý. */
const REPEAT_MIN_WORD_CHARS = 3;

/** Luật chữ thumbnail chuyện đời — mô tả trừu tượng, KHÔNG ví dụ nguyên văn (AI hay chép). */
export const LIFE_THUMB_TEXT_RULE =
  `2–${LIFE_THUMB_MAX_WORDS} từ IN HOA, tối đa ${LIFE_THUMB_MAX_CHARS} ký tự, tối đa 2 dòng: vai vế (MẸ / CON / CHỒNG / VỢ / DÂU…) + hành động phũ, hoặc vai vế + một con số; ` +
  "người lướt đọc 1 giây là hiểu ai làm gì ai. KHÔNG lặp ý chính của tiêu đề (tiêu đề đã nói gì thì chữ thumbnail nói mặt khác của chuyện), " +
  "KHÔNG hình ảnh ẩn dụ văn vẻ, KHÔNG tên nhân vật, KHÔNG nói kết quả, và phải đúng với truyện (đừng gán tội / hành động trái với diễn biến thật)";

/** Gợi ý khung hình của từng phương án chuyện đời, nối sau prompt AI viết. */
export const LIFE_THUMB_STYLE: Record<ThumbId, string> = {
  a: "confrontation: the victim and the wrongdoer BOTH clearly visible and facing each other, one refusing or pointing a finger, the other hurt or defensive, both faces readable and emotional, figures in the upper two-thirds, darker bottom third, realistic cinematic photo, high contrast",
  b: "close-up of the main character's face filling about 50% of the frame, looking straight into the camera, holding the story's key object which is lit up clearly, strong emotion, face on the LEFT, darker simpler RIGHT 40% for text, realistic cinematic photo, high contrast",
  c: "reversal moment: the wrongdoer's stunned, frozen face in close-up (eyes wide, mouth slightly open) as if just hearing something unexpected, NO reveal of what it is, face on the LEFT, darker simpler RIGHT 40% for text, realistic cinematic photo, high contrast",
};

/** Mô tả mỗi phương án cho schema meta (tiếng Anh, cho model ảnh). */
export const LIFE_THUMB_PROMPT_A =
  "English image prompt, thumbnail A (confrontation): the victim and the wrongdoer of THIS story both clearly visible, one refusing / pointing a finger, the other hurt, realistic Vietnamese middle-aged faces with strong emotion; must match what really happens in the story";
export const LIFE_THUMB_PROMPT_B =
  "English image prompt, thumbnail B: close-up of the main character's face (~50% of the frame) looking straight at the camera, holding the story's KEY OBJECT which is clearly lit, strong emotion, face on the LEFT half, darker simpler RIGHT 40% for text";
export const LIFE_THUMB_PROMPT_C =
  "English image prompt, thumbnail C (reversal): the WRONGDOER's stunned frozen face in close-up, eyes wide, as if hearing something unexpected; do NOT reveal what; face on the LEFT half, darker simpler RIGHT 40% for text";

const normalizeWords = (text: string) =>
  text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Ép chữ thumbnail về luật: IN HOA, tối đa 4 từ và 16 ký tự (bỏ bớt từ cuối). Một từ dài hơn 16 ký tự giữ nguyên. */
export function clampLifeThumbText(text: string): string {
  const words = text.trim().toUpperCase().replace(/["“”'.]/g, "").split(/\s+/).filter(Boolean).slice(0, LIFE_THUMB_MAX_WORDS);
  while (words.length > 1 && words.join(" ").length > LIFE_THUMB_MAX_CHARS) words.pop();
  return words.join(" ");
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
