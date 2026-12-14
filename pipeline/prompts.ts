import { z } from "zod";
import type { Chapter, Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import type { SeoTrendHints } from "@/lib/trends";
import { HOOK_TITLE_RULE, NO_NAME_RULE, THUMB_TEXT_RULE } from "@/lib/meta-rules";
import {
  isLifeStory, LIFE_ART_STYLE, LIFE_LOOK_RULE, LIFE_META_SYSTEM, LIFE_SCENES_SYSTEM, LIFE_THUMB_TEXT_RULE, LIFE_TITLE_RULE,
} from "@/lib/story/life";
import { keepPromiseThumbTexts, lifePromiseBlock, lifePromiseOf, offPromiseThumbTexts } from "@/lib/story/life-promise";
import { fixMetaThumbNumbers, LIFE_THUMB_CAST_FIELD, LIFE_THUMB_CAST_RULE, LIFE_THUMB_PROMPT_A, LIFE_THUMB_PROMPT_B, LIFE_THUMB_PROMPT_C, thumbNumbersOk, type LifeThumbFacts } from "@/lib/story/life-thumb";

// Phong cách donghua 3D (hoạt hình tiên hiệp 3D Trung Quốc) — kiểu khán giả kênh tu tiên quen mắt.
const ART_STYLE =
  "Chinese 3D donghua CG animation still, xianxia cultivation world, premium 3D anime render, Unreal Engine 5, octane render, beautiful handsome characters with flawless detailed faces and long flowing hair, fully clothed in ornate layered hanfu robes with embroidery, glowing spiritual energy and qi aura, floating immortal mountains, sea of clouds, volumetric god rays, cinematic composition, depth of field, ultra detailed, 8k, no text, no watermark, no nudity";

export const metaSchema = z.object({
  title: z.string().describe(`Tiêu đề YouTube 40–75 ký tự về khoảnh khắc gay cấn nhất chương; ${HOOK_TITLE_RULE}`),
  titleAlternatives: z.array(z.string()).describe("2 phương án tiêu đề giật tít khác, góc tò mò khác nhau, cùng khuôn"),
  description: z.string().describe("Mô tả 220–300 từ, chia 3–4 đoạn: câu đầu tiên chứa tên truyện; tóm tắt hấp dẫn không spoil kết; nhắc tên truyện ít nhất 2 lần và lồng tự nhiên ít nhất 1/3 số tag (không nhồi nhét); kêu gọi đăng ký/like/bật chuông; dòng cuối 3–5 hashtag"),
  tags: z.array(z.string()).describe("15–25 tag tiếng Việt CÓ DẤU viết y như người xem gõ tìm (vd 'truyện tu tiên', KHÔNG viết 'truyen tu tien'); ít nhất 5 tag lấy nguyên văn từ danh sách từ khóa vidIQ, tổng 300–480 ký tự; tag đầu tiên là từ khóa tìm kiếm thật điểm cao nhất, có tên truyện; trộn tag ngắn 1–2 từ và tag dài 3+ từ; không trùng nhau"),
  shortTitle: z.string().describe(`Tiêu đề Short ≤ 60 ký tự, có #shorts; ${HOOK_TITLE_RULE}`),
  shortDescription: z.string().describe("1–2 câu có tên truyện, mời xem video full trên kênh, kèm #shorts"),
  shortScript: z.string().describe("Lời đọc cho Short 90–130 từ: hook cực mạnh câu đầu, kể đoạn gay cấn nhất, dừng ở cao trào, câu cuối mời xem video full"),
  thumbnailText: z.string().describe(`Chữ trên thumbnail: ${THUMB_TEXT_RULE}; ${NO_NAME_RULE}`),
  thumbnailPrompt: z.string().describe("English image prompt for a YouTube thumbnail: extreme close-up of the main character's face and upper body at the most dramatic moment, intense emotion (rage, shock, cold killing intent), glowing eyes or energy, one clear focal point placed on the LEFT half, darker simpler RIGHT 40% for big text, high contrast, saturated colors, strong rim light"),
  characterLook: z.string().describe("English: mô tả ngoại hình nhân vật chính để giữ nhất quán giữa các ảnh"),
});

/** Chuyện đời: cùng các trường nhưng luật tiêu đề / chữ thumbnail / ảnh thumbnail theo kênh trung niên. */
export const lifeMetaSchema = metaSchema.omit({ thumbnailText: true, thumbnailPrompt: true, characterLook: true }).extend({
  title: z.string().describe(`Tiêu đề YouTube: CHÉP ĐÚNG tiêu đề truyện đã khoá ở khối LỜI HỨA ĐÃ KHOÁ, không đổi chữ nào (tiêu đề video, thumbnail và cảnh mở đầu chung một lời hứa); ${LIFE_TITLE_RULE}`),
  // 2 dòng đầu mô tả hiện ở kết quả tìm kiếm + cạnh video đề xuất (~150 ký tự): phải lặp đúng cặp quan hệ + mâu thuẫn của TIÊU ĐỀ VIDEO.
  description: z.string().describe("Mô tả 200–280 từ, 3–4 đoạn, KỂ HƯ CẤU (không viết 'chuyện có thật'). CÂU ĐẦU ≤ 150 ký tự: nói lại đúng cặp quan hệ + mâu thuẫn + biến cố của TIÊU ĐỀ VIDEO ở trường title (cùng từ khóa, vd 'người chồng bỏ vợ nghèo để lấy vợ giàu, 10 năm sau trở về…'), KHÔNG mở bằng tên truyện dài hay câu giới thiệu chung ('là một câu chuyện…'). Câu thứ hai nêu câu hỏi khiến người ta muốn nghe (không spoil kết). Phần sau tóm tắt hấp dẫn, lồng tự nhiên vài tag đúng truyện; 1 câu mời đăng ký + câu hỏi bình luận gắn với truyện; dòng cuối 3–5 hashtag đúng truyện."),
  titleAlternatives: z.array(z.string()).describe(`ĐÚNG 2 phương án tiêu đề khác (tiêu đề truyện là phương án 1): đổi góc tò mò và cách bỏ lửng, cùng khuôn, TRUNG THÀNH với dàn ý — chỉ dùng chi tiết có trong truyện, không bịa; ${LIFE_TITLE_RULE}`),
  tags: z.array(z.string()).describe("12–18 tag tiếng Việt CÓ DẤU như người xem gõ tìm; ÍT NHẤT MỘT NỬA nói đúng truyện NÀY (cặp quan hệ + mâu thuẫn + biến cố, vd 'chồng bỏ vợ nghèo', 'người chồng bội bạc', '10 năm sau trở về'); phần còn lại là tag ngách ('chuyện đời', 'truyện audio cảm động', 'chuyện vợ chồng'); tag từ danh sách vidIQ chỉ dùng khi ĐÚNG nội dung truyện; CẤM 'có thật'/'người thật việc thật' (truyện hư cấu), CẤM quan hệ không có trong truyện (vd 'tình cha con' cho truyện vợ chồng) và tag chung chung kiểu 'câu chuyện ý nghĩa'; tổng 250–450 ký tự; không trùng"),
  shortTitle: z.string().describe(`Tiêu đề Short ≤ 60 ký tự, có #shorts; ${LIFE_TITLE_RULE}`),
  shortScript: z.string().describe("Lời đọc Short 30–50 giây (70–110 từ) — cũng là đoạn mở đầu 0–40 giây của video dài: câu đầu (dưới 20 từ) là biến cố đau nhất, KHÔNG mở bằng tuổi/tên/quê/nghề ('Tôi năm nay … tuổi'), kể tình huống hấp dẫn nhất, dừng ngay trước sự thật, câu cuối mời nghe trọn câu chuyện trên kênh"),
  thumbnailCast: z.string().describe(LIFE_THUMB_CAST_FIELD),
  thumbnailText: z.string().describe(`Chữ trên thumbnail phương án B: ${LIFE_THUMB_TEXT_RULE}`),
  thumbnailTextConfront: z.string().describe(`Chữ thumbnail phương án A (khác chữ B, mặt khác của chuyện): ${LIFE_THUMB_TEXT_RULE}`),
  thumbnailTextReversal: z.string().describe(`Chữ thumbnail phương án C (khác chữ A và B, mặt khác của chuyện): ${LIFE_THUMB_TEXT_RULE}`),
  thumbnailPrompt: z.string().describe(LIFE_THUMB_PROMPT_B),
  thumbnailPromptConfront: z.string().describe(LIFE_THUMB_PROMPT_A),
  thumbnailPromptReversal: z.string().describe(LIFE_THUMB_PROMPT_C),
  characterLook: z.string().describe("English: appearance of the main character (age, face, hair, everyday modern Vietnamese clothes) to keep images consistent"),
});

/** System + prompt gửi AI — tách ra để màn flow hiện lại đúng thứ đã gửi. */
export function metaRequest(s: Series, c: Chapter, seo?: string | null, trends?: SeoTrendHints | null) {
  const keywords = seo
    ? `\n\nTừ khóa người xem Việt Nam tìm thật trên YouTube (vidIQ, xếp theo điểm — điểm cao = nhiều lượt tìm, ít cạnh tranh). Tiêu đề giật tít KHÔNG chèn từ khóa; đoạn đầu mô tả và tag đầu dùng từ khóa điểm cao; không nhồi nhét:\n${seo}`
    : "";
  // Xu hướng hiện tại của ngách (vidIQ): tham khảo, không bắt chước nguyên văn.
  const trendNote = trends
    ? `\n\nXu hướng đang ăn view của ngách (tham khảo cách đặt, KHÔNG sao chép nguyên văn):${trends.titlePatterns.length ? `\n- Mẫu tiêu đề: ${trends.titlePatterns.join(" | ")}` : ""}${trends.thumbnailPatterns.length ? `\n- Mẫu thumbnail: ${trends.thumbnailPatterns.join(" | ")}` : ""}`
    : "";
  if (isLifeStory(s)) {
    const promiseBlock = lifePromiseBlock(lifePromiseOf(c));
    const prompt = `Kênh: ${s.title}\nĐây là MỘT câu chuyện độc lập (không phải chương của bộ dài — mô tả không nhắc "chương"; câu đầu mô tả chứa tiêu đề truyện).\n\nTruyện: ${c.title}\n\n${promiseBlock}\n\nDàn ý (nguồn sự thật cho các phương án tiêu đề — không thêm chi tiết ngoài dàn ý và truyện):\n${c.outline}\n\nNội dung:\n${c.content}${keywords}${trendNote}\n\n${LIFE_THUMB_CAST_RULE}`;

    return { system: LIFE_META_SYSTEM, prompt };
  }

  return {
    system: "Bạn là chuyên gia YouTube kênh truyện audio tiên hiệp Việt Nam, tối ưu CTR và retention.",
    prompt: `Truyện: ${s.title}\nCốt truyện: ${s.premise}\nNhân vật/bối cảnh:\n${s.bible.slice(0, 3000)}\n\nChương ${c.number}: ${c.title}\n${c.content}${keywords}${trendNote}`,
  };
}

/** Meta chuyện đời AI sinh ra. */
type LifeMeta = z.infer<typeof lifeMetaSchema>;

/** Yêu cầu sinh meta: prompt đã dựng (`metaRequest`) cộng bài học của vai SEO. */
type MetaGeneration<T> = {
  /** Cặp system + prompt gốc. */
  request: ReturnType<typeof metaRequest>;
  /** Bài học đã nạp cho vai SEO. */
  lessons: Awaited<ReturnType<typeof lessonsFor>>;
  /** Schema meta của thể loại. */
  schema: z.ZodType<T>;
  /** Prompt gửi lần này (gốc hoặc kèm lưu ý sinh lại). */
  prompt: string;
};

/** Một lượt AI sinh meta: tiêu đề/mô tả quyết định lượt bấm nên dùng model tốt (Gemini: danh sách quality, không phải flash-lite). */
function generateMeta<T>(o: MetaGeneration<T>): Promise<T> {
  const system = withCrewLessons({ text: o.request.system, lessons: o.lessons });

  const meta = textProvider().generateJson({ ...o.request, prompt: o.prompt, system, schema: o.schema, temperature: 0.8, tier: "quality", job: "seo" });

  return meta;
}

/** Lưu ý sinh lại khi chữ thumbnail có con số không có ở tiêu đề/dàn ý (#10013: "21 NĂM" trong khi truyện 28 năm). */
const THUMB_NUMBER_NOTE = "LƯU Ý: lần trước chữ thumbnail có con số không khớp tiêu đề/dàn ý. Chỉ dùng con số CÓ trong tiêu đề hoặc dàn ý, hoặc không dùng số.";

/** Lưu ý sinh lại khi chữ thumbnail nhắc vai vế ngoài lời hứa (#8: tiêu đề vợ–chồng nhưng thumbnail "MẸ ÉP TÁI HỢP"). */
function thumbPromiseNote(roles: readonly string[]): string {
  const allowed = roles.join(", ") || "đúng cặp quan hệ của tiêu đề";
  const note = `LƯU Ý: lần trước chữ thumbnail nhắc vai vế ngoài lời hứa. Chỉ dùng vai vế trong tiêu đề (${allowed}), không thêm vai khác.`;

  return note;
}

/**
 * Meta chuyện đời: sinh lại tối đa 1 lần khi chữ thumbnail sai (số lệch hoặc vai vế ngoài lời hứa, gộp lưu ý), rồi máy sửa nốt — bỏ số sai, thay chữ lệch
 * vai bằng chữ đúng lời hứa — và khoá `title` = tiêu đề chương (render không chọn tiêu đề khác, AC-6/AC-7).
 */
async function lifeMeta(chapter: Chapter, gen: Omit<MetaGeneration<LifeMeta>, "prompt" | "schema">): Promise<LifeMeta> {
  const promise = lifePromiseOf(chapter);
  const facts = (title: string): LifeThumbFacts => ({ title, chapterTitle: chapter.title, outline: chapter.outline });
  const generate = (prompt: string) => generateMeta({ ...gen, schema: lifeMetaSchema, prompt });
  const first = await generate(gen.request.prompt);
  const notes = [
    ...(thumbNumbersOk(first, facts(first.title)) ? [] : [THUMB_NUMBER_NOTE]),
    ...(offPromiseThumbTexts(first, promise).length ? [thumbPromiseNote(promise.roles)] : []),
  ];
  const settled = notes.length ? await generate(`${gen.request.prompt}\n\n${notes.join("\n")}`) : first;
  const numbersFixed = fixMetaThumbNumbers(settled, facts(settled.title));

  const locked = keepPromiseThumbTexts(numbersFixed, promise);

  return { ...locked, title: chapter.title };
}

export async function videoMeta(s: Series, c: Chapter, seo?: string | null, trends?: SeoTrendHints | null) {
  const request = metaRequest(s, c, seo, trends);
  const lessons = await lessonsFor({ role: "seo", channel: s.channel });
  if (isLifeStory(s)) {
    return lifeMeta(c, { request, lessons });
  }

  const meta = await generateMeta({ request, lessons, schema: metaSchema, prompt: request.prompt });

  return meta;
}

export function scenesRequest(characterLook: string, scenes: string[], life = false) {
  return {
    system: life ? LIFE_SCENES_SYSTEM : "You write prompts for an image model illustrating a Chinese xianxia audio story.",
    prompt: `Main character look (keep consistent): ${characterLook}

For EACH numbered scene below write one vivid English image prompt (subject, dynamic pose, setting, mood, cinematic camera angle) and mark action=true if the scene is a fight, chase, explosion, technique release or other intense moment; mark hero=true if the MAIN CHARACTER is visible in the image. Exactly ${scenes.length} items, same order.

${scenes.map((t, i) => `${i + 1}. ${t.slice(0, 600)}`).join("\n\n")}`,
  };
}

/** Một prompt ảnh (tiếng Anh) cho mỗi phân cảnh, theo đúng thứ tự. */
/** Mỗi lượt AI viết tối đa ngần này prompt — nhiều hơn AI hay trả thiếu, ảnh bị lặp lại lệch cốt truyện. */
const SCENE_BATCH = 20;

/** `life`: chuyện đời — ảnh điện ảnh chân thực thay cho donghua tiên hiệp. */
export async function scenePrompts(characterLook: string, scenes: string[], life = false) {
  const out: { prompt: string; action: boolean; hero?: boolean }[] = [];
  for (let i = 0; i < scenes.length; i += SCENE_BATCH) {
    const part = scenes.slice(i, i + SCENE_BATCH);
    const { scenes: got } = await textProvider().generateJson({
      ...scenesRequest(characterLook, part, life),
      schema: z.object({ scenes: z.array(z.object({ prompt: z.string(), action: z.boolean(), hero: z.boolean() })) }),
      temperature: 0.7,
      tier: "cheap",
      job: "scene-prompts",
    });
    // Thiếu prompt cho cảnh nào thì dùng chính đoạn truyện của cảnh đó (đúng nội dung) thay vì lặp prompt cảnh khác.
    part.forEach((text, k) => out.push(got[k] ?? { prompt: `${characterLook}. Scene: ${text.slice(0, 300)}`, action: false }));
  }

  return scenes.map((_, i) => {
    const sc = out[i];
    return {
      prompt: life
        ? `${sc?.prompt ?? characterLook}, ${LIFE_ART_STYLE}`
        : `${sc?.prompt ?? characterLook}, ${sc?.action ? "dynamic action shot, motion, glowing spiritual energy, sparks, " : ""}${ART_STYLE}`,
      action: Boolean(sc?.action),
      hero: Boolean(sc?.hero),
    };
  });
}

export { ART_STYLE };

/** Mô tả ngoại hình nhân vật chính (tiếng Anh) cho prompt ảnh — video chương nội bộ chỉ cần thứ này, không cần cả bộ SEO. */
export async function characterLookFor(s: Series) {
  return textProvider().generateJson({
    system: "You describe fictional characters for an image model. Always answer in ENGLISH, even if the story is in Vietnamese.",
    prompt: `Truyện: ${s.title}\nNhân vật/bối cảnh:\n${s.bible.slice(0, 3000)}\n\nDescribe the MAIN CHARACTER's appearance in ENGLISH for an image model (visual only: age, face, hair, eyes, outfit colors, accessories). ${isLifeStory(s) ? LIFE_LOOK_RULE : `Ancient Chinese xianxia world: outfit is hanfu robes or ancient armor — nothing modern (no "tactical", no leather jacket).`} No names of techniques, no Vietnamese.`,
    schema: z.object({ characterLook: z.string().describe("ENGLISH ONLY, visual details only: age, face, hair, eyes, outfit colors, accessories; 1–2 sentences") }),
    temperature: 0.2,
    tier: "cheap",
    job: "scene-prompts",
  });
}
