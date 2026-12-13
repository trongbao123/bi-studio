// "Đạo diễn giọng đọc" cho truyện chuyện đời (chủ kênh 17/11/2026: một giọng đọc đều đều, nhanh → "đéo truyền cảm"):
// AI chia truyện thành lượt lời (người kể "tôi" / từng nhân vật) kèm "style" mô tả cảm xúc cho TTS, rồi phân vai:
// mỗi nhân vật một giọng Gemini theo giới tính + tuổi. Gemini TTS nhận tối đa 2 giọng / lượt gọi → gom các lượt
// liền nhau thành nhóm ≤ 2 giọng. CHỮ của truyện giữ nguyên (kiểm lại).
// Chủ kênh 6/12/2026 chê giọng "ngắt rồi rề rề cho kịp chạy chữ": bỏ hẳn nhấn nhá theo cảm xúc (nhịp/cao độ riêng
// từng lượt) và thẻ hơi thở chèn khoảng lặng. Cảm xúc giờ chỉ còn qua "style" (đọc cho TTS, không đọc thành tiếng)
// và giọng đọc; khoảng lặng chỉ còn TURN_GAP khi đổi người nói.
import { z } from "zod";
import { textProvider } from "@/lib/ai";
import { packChunks, sentences } from "./text";

export const NARRATOR = "narrator";

/** Giọng Gemini theo giới tính / lứa tuổi (mô tả của Google: Gacrux Mature, Sulafat Warm, Vindemiatrix Gentle…). */
const VOICES = {
  female: { old: ["Gacrux", "Sulafat"], mid: ["Sulafat", "Vindemiatrix", "Achernar"], young: ["Leda", "Aoede", "Despina"] },
  male: { old: ["Algenib", "Schedar"], mid: ["Charon", "Iapetus", "Orus"], young: ["Achird", "Puck", "Umbriel"] },
} as const;

export type Gender = "male" | "female";
export type Person = { name: string; gender: Gender; age: number };
export type Turn = { speaker: string; style: string; text: string };
export type Script = { narrator: { gender: Gender; age: number }; characters: Person[]; turns: Turn[] };

const band = (age: number) => (age >= 50 ? "old" : age >= 28 ? "mid" : "young");

/**
 * Phân vai: người kể trước, rồi nhân vật nhiều lời thoại trước; mỗi người lấy giọng đầu tiên còn trống trong nhóm tuổi/giới
 * của mình (hết thì lấy nhóm khác cùng giới, rồi mới dùng lại). Trả map speaker → voice.
 */
export type VoiceTable = Record<Gender, Record<"old" | "mid" | "young", readonly string[]>>;

/** Phân giọng theo nhân vật, dành riêng preset chủ kênh chọn cho người dẫn. */
export function castVoices(s: Pick<Script, "narrator" | "characters" | "turns">, table: VoiceTable = VOICES, narratorPreset?: string): Record<string, string> {
  const used = new Set<string>();
  let narrator = "";
  const pick = (g: Gender, age: number) => {
    const order = [...table[g][band(age)], ...Object.values(table[g]).flat()];
    // Hết giọng trống (vd ivoi chỉ 2 giọng nữ thường) → dùng lại, nhưng tránh trùng giọng người kể.
    const v = order.find((x) => !used.has(x)) ?? order.find((x) => x !== narrator) ?? table[g][band(age)][0];
    used.add(v);
    return v;
  };
  narrator = narratorPreset ?? pick(s.narrator.gender, s.narrator.age);
  used.add(narrator);
  const cast: Record<string, string> = { [NARRATOR]: narrator };
  const lines = (n: string) => s.turns.filter((t) => t.speaker === n).length;
  for (const c of [...s.characters].sort((a, b) => lines(b.name) - lines(a.name))) cast[c.name] = pick(c.gender, c.age);
  return cast;
}

export const stripTags = (t: string) => t.replace(/<[^>]{1,30}>/g, " ").replace(/\s+/g, " ").trim();
/** So khớp chữ: bỏ thẻ, dấu câu, khoảng trắng, hoa/thường. */
const letters = (t: string) => stripTags(t).normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Kịch bản giữ đúng chữ truyện không (cho phép lệch ≤ 1% ký tự — AI hay đổi một dấu gạch thoại, ngoặc). */
export function faithful(original: string, turns: Turn[]) {
  const a = letters(original);
  const b = letters(turns.map((t) => t.text).join(" "));
  if (!a.length) return false;
  if (a === b) return true;
  // Lệch độ dài lớn = AI bỏ/thêm đoạn → không nhận.
  if (Math.abs(a.length - b.length) / a.length > 0.01) return false;
  let same = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] === b[i]) same++;
  return same / a.length > 0.97;
}

/** Gom lượt liền nhau thành nhóm gọi TTS: ≤ 2 giọng khác nhau, ≤ maxChars ký tự. */
export function groupTurns(turns: Turn[], cast: Record<string, string>, maxChars = 3000): Turn[][] {
  const groups: Turn[][] = [];
  let cur: Turn[] = [];
  let voices = new Set<string>();
  let size = 0;
  for (const t of turns) {
    const v = cast[t.speaker] ?? cast[NARRATOR];
    const next = new Set(voices).add(v);
    if (cur.length && (next.size > 2 || size + t.text.length > maxChars)) {
      groups.push(cur);
      cur = [];
      voices = new Set();
      size = 0;
    }
    cur.push(t);
    voices.add(v);
    size += t.text.length;
  }
  if (cur.length) groups.push(cur);
  return groups;
}

const scriptSchema = z.object({
  narrator: z.object({ gender: z.enum(["male", "female"]), age: z.number() }),
  characters: z.array(z.object({ name: z.string(), gender: z.enum(["male", "female"]), age: z.number() })),
  turns: z.array(z.object({ speaker: z.string(), style: z.string(), text: z.string() })),
});

/** Cache đọc lại phải đúng schema và giữ nội dung chương hiện tại. */
export function cachedVoiceScript(stored: string, source: string): Script | null {
  try {
    const script = scriptSchema.parse(JSON.parse(stored));
    return script.turns.length && faithful(source, script.turns) ? script : null;
  } catch {
    return null;
  }
}

/** Đổi người nói thì ngừng một nhịp như người thật đối đáp — khoảng lặng DUY NHẤT còn lại trong đường đọc (chủ
 * kênh 6/12/2026: bỏ nhấn nhá theo cảm xúc và khoảng lặng chèn theo thẻ hơi thở, xem AC-1/AC-2 LIFE-VOICE-CLEAN). */
export const TURN_GAP = 0.3;

export type IvoiSegment = { voice: string; text: string; pauseAfter: number };

/**
 * Trần ký tự mỗi đoạn phân vai (ivoi/VieNeu) — THẤP HƠN HẲN `maxChars` gọi TTS (review vòng 1, 6/12/2026: gộp tới
 * hết `maxChars` làm mất mốc phụ đề, mô phỏng ra đoạn ~3.800 ký tự/~4 phút giọng chỉ còn silencedetect ước làm neo).
 * Mỗi lượt AI đạo diễn chia là MỘT mốc phụ đề nên không gộp qua ranh giới lượt; lượt tự nó dài hơn trần này mới cắt
 * thêm, và cắt ở ranh giới câu (không cắt giữa câu).
 */
const CAST_SEGMENT_MAX_CHARS = 600;

/**
 * Chia lượt đã phân vai thành đoạn cho TTS một-giọng-mỗi-lượt-gọi (ivoi/VieNeu). KHÔNG gộp qua ranh giới lượt lời —
 * mỗi lượt AI chia giữ nguyên làm một hay nhiều đoạn riêng, để ranh giới đoạn luôn là mốc phụ đề chính xác. Lượt
 * ≤ `CAST_SEGMENT_MAX_CHARS` gửi NGUYÊN VĂN `stripTags(t.text)` (review vòng 2, 6/12/2026: tách câu rồi nối lại
 * bằng dấu cách làm hỏng số kiểu Việt khi `sentences()` còn lỗi, vd "3.500.000" → "3. 500. 000"; nay `sentences()`
 * đã không tách dấu chấm giữa hai chữ số — xem `pipeline/text.ts` — nhưng đường ngắn hơn trần vẫn đi thẳng, không
 * qua tách/nối câu, cho chắc chữ đọc nguyên văn). Chỉ lượt dài hơn trần mới tách ở ranh giới câu rồi gộp lại theo
 * `CAST_SEGMENT_MAX_CHARS`. Câu chỉ còn dấu câu sau khi bỏ thẻ hơi thở (`stripTags`) bị bỏ — tránh job rỗng/đọc ra
 * tiếng rác (hồi quy #88). Đổi giọng giữa hai lượt (lượt rỗng bị bỏ không tính) mới chèn khoảng lặng `TURN_GAP`.
 */
export function ivoiSegments(turns: Turn[], cast: Record<string, string>, maxChars: number): IvoiSegment[] {
  const cap = Math.min(maxChars, CAST_SEGMENT_MAX_CHARS);
  const spokenTurns = turns
    .map((t) => ({ voice: cast[t.speaker] ?? cast[NARRATOR], text: stripTags(t.text) }))
    .filter((t) => /[\p{L}\p{N}]/u.test(t.text));
  const out: IvoiSegment[] = [];
  for (const [i, t] of spokenTurns.entries()) {
    const pieces =
      t.text.length <= cap
        ? [t.text]
        : packChunks(sentences(t.text).filter((s) => /[\p{L}\p{N}]/u.test(s)), cap).map((s) => s.join(" "));
    for (const piece of pieces) out.push({ voice: t.voice, text: piece, pauseAfter: 0 });
    const next = spokenTurns[i + 1];
    if (next && next.voice !== t.voice) out[out.length - 1].pauseAfter = TURN_GAP;
  }
  return out;
}

/** Mỗi lượt gọi đạo diễn tối đa ngần này từ: truyện 1 tiếng (~12.000 từ) gửi một lần thì JSON vượt giới hạn đầu ra 32k token. */
export const DIRECT_PART_WORDS = 2500;

// Chương lưu đoạn văn cách nhau bởi xuống dòng (một hoặc hai) — tách theo mọi xuống dòng.
const paragraphs = (t: string) => t.split(/\n+/).map((x) => x.trim()).filter(Boolean);

/** Cắt truyện theo đoạn văn thành các phần ≤ maxWords từ (không cắt giữa đoạn). */
export function splitForDirecting(content: string, maxWords = DIRECT_PART_WORDS): string[] {
  const parts: string[] = [];
  let cur: string[] = [];
  let words = 0;
  for (const para of paragraphs(content)) {
    const w = para.split(/\s+/).length;
    if (cur.length && words + w > maxWords) {
      parts.push(cur.join("\n\n"));
      cur = [];
      words = 0;
    }
    cur.push(para);
    words += w;
  }
  if (cur.length) parts.push(cur.join("\n\n"));
  return parts;
}

/** Ghép kịch bản từng phần: người kể lấy phần đầu, nhân vật gộp theo tên (phần sau không ghi đè phần trước). */
export function mergeScripts(parts: Script[]): Script {
  const characters: Person[] = [];
  for (const p of parts) for (const c of p.characters) if (!characters.some((x) => x.name === c.name)) characters.push(c);
  return { narrator: parts[0].narrator, characters, turns: parts.flatMap((p) => p.turns) };
}

async function directPart(content: string, known: Person[]): Promise<Script | null> {
  const script = await textProvider().generateJson({
    system: "You are an audiobook director casting and directing a Vietnamese emotional family-drama story told in first person ('tôi').",
    prompt: `Chia ${known.length ? "đoạn truyện" : "truyện"} dưới đây thành các LƯỢT ĐỌC theo đúng thứ tự, phủ TOÀN BỘ văn bản, KHÔNG sửa, KHÔNG bỏ, KHÔNG thêm chữ nào của truyện.
- speaker: "${NARRATOR}" cho lời kể của nhân vật "tôi" (kể cả khi "tôi" nói thoại); tên nhân vật cho lời thoại của nhân vật đó (chỉ phần trong lời thoại; phần dẫn "– Khoa nói" vẫn thuộc ${NARRATOR}).
- style: tiếng Anh ≤ 8 từ, tả CẢM XÚC của lượt đó, KHÔNG gợi ý tốc độ đọc (không "slowly"/"very slow"/"quick" — review vòng 1: Gemini dự phòng vẫn đọc theo tốc độ trong style, ngược AC-1); vd "holding back tears", "cold, dismissive, impatient", "warm, gentle", "trembling, choked up". Người kể là người già từng trải: cảm xúc rõ (nghẹn, run, uất, nhẹ nhõm…) đổi theo từng đoạn, KHÔNG đều đều.
- text: nguyên văn đoạn đó, giữ ĐÚNG chữ gốc. KHÔNG chèn thẻ/ký hiệu nào (không <sigh>, <long pause>…) — cảm xúc chỉ thể hiện qua "style" và giọng đọc, không qua khoảng lặng chèn thêm.
- Lượt người kể dài tối đa ~6 câu; đổi cảm xúc thì tách lượt mới.
- narrator: giới tính + tuổi của "tôi". characters: mọi nhân vật có lời thoại (tên đúng như speaker), giới tính, tuổi ước lượng.${
      known.length ? `\n- Đây là một đoạn giữa truyện. Nhân vật đã xuất hiện ở các đoạn trước — người nào nói lại thì dùng ĐÚNG tên này làm speaker: ${known.map((c) => `${c.name} (${c.gender}, ${c.age})`).join(", ")}.` : ""
    }

TRUYỆN:
${content}`,
    schema: scriptSchema,
    maxOutputTokens: 32000,
    temperature: 0.3,
    tier: "quality",
    job: "voice-cast",
  });
  const turns = script.turns.filter((t) => stripTags(t.text));
  if (!faithful(content, turns)) return null;
  return { ...script, turns };
}

/**
 * AI dựng kịch bản đọc, chia phần ≤ DIRECT_PART_WORDS từ cho truyện dài. Phần nào AI không giữ đúng chữ thì phần đó
 * đọc bằng giọng người kể (không bỏ cả kịch bản); không phần nào dựng được → null (người gọi đọc một giọng như cũ).
 */
export async function directScript(content: string): Promise<Script | null> {
  const chunks = splitForDirecting(content);
  const parts: (Script | null)[] = [];
  for (const chunk of chunks) {
    const known = parts.flatMap((p) => p?.characters ?? []);
    parts.push(await directPart(chunk, known));
  }
  const ok = parts.filter((p): p is Script => p != null);
  if (!ok.length) return null;
  return mergeScripts(parts.map((p, i) => p ?? { narrator: ok[0].narrator, characters: [], turns: paragraphs(chunks[i]).map((text) => ({ speaker: NARRATOR, style: "", text })) }));
}
