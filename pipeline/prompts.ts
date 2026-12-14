import { z } from "zod";
import type { Chapter, Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { SeoTrendHints } from "@/lib/trends";
import { hookTitleRule, noNameRule, thumbTextRule } from "@/lib/meta-rules";
import {
  isLifeStory, lifeArtStyle, lifeLookRule, lifeMetaSystem, lifeScenesSystem, lifeThumbTextRule, lifeTitleRule,
} from "@/lib/story/life";
import { keepPromiseThumbTexts, lifePromiseBlock, lifePromiseOf, offPromiseThumbTexts } from "@/lib/story/life-promise";
import { fixMetaThumbNumbers, lifeThumbCastField, lifeThumbCastRule, lifeThumbPromptA, lifeThumbPromptB, lifeThumbPromptC, thumbNumbersOk, type LifeThumbFacts } from "@/lib/story/life-thumb";

/** Số ký tự đầu của story bible đưa vào prompt meta và mô tả nhân vật tiên hiệp. */
const XIANXIA_BIBLE_CHARS = 3000;

/** Kiểu vẽ donghua 3D nối vào prompt ảnh tiên hiệp. */
export const artStyle = (): string => promptText(PipelinePromptKey.ImageArtStyle);

/** Schema meta tiên hiệp; mô tả trường lấy từ kho prompt nên dựng lúc gọi, không lúc nạp module. */
export function metaSchema() {
  const schema = z.object({
    title: z.string().describe(promptText(PipelinePromptKey.MetaSchemaTitle, { hookTitleRule: hookTitleRule() })),
    titleAlternatives: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaSchemaTitleAlts)),
    description: z.string().describe(promptText(PipelinePromptKey.MetaSchemaDescription)),
    tags: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaSchemaTags)),
    shortTitle: z.string().describe(promptText(PipelinePromptKey.MetaSchemaShortTitle, { hookTitleRule: hookTitleRule() })),
    shortDescription: z.string().describe(promptText(PipelinePromptKey.MetaSchemaShortDescription)),
    shortScript: z.string().describe(promptText(PipelinePromptKey.MetaSchemaShortScript)),
    thumbnailText: z.string().describe(promptText(PipelinePromptKey.MetaSchemaThumbText, { thumbTextRule: thumbTextRule(), noNameRule: noNameRule() })),
    thumbnailPrompt: z.string().describe(promptText(PipelinePromptKey.ImageSchemaThumbPrompt)),
    characterLook: z.string().describe(promptText(PipelinePromptKey.MetaSchemaCharacterLook)),
  });

  return schema;
}

/** Chuyện đời: cùng các trường nhưng luật tiêu đề / chữ thumbnail / ảnh thumbnail theo kênh trung niên; mô tả mở bằng đúng cặp quan hệ + mâu thuẫn của tiêu đề video. */
export function lifeMetaSchema() {
  const schema = metaSchema().omit({ thumbnailText: true, thumbnailPrompt: true, characterLook: true }).extend({
    title: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaTitle, { lifeTitleRule: lifeTitleRule() })),
    description: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaDescription)),
    titleAlternatives: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaLifeSchemaTitleAlts, { lifeTitleRule: lifeTitleRule() })),
    tags: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaLifeSchemaTags)),
    shortTitle: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaShortTitle, { lifeTitleRule: lifeTitleRule() })),
    shortScript: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaShortScript)),
    thumbnailCast: z.string().describe(lifeThumbCastField()),
    thumbnailText: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaThumbTextB, { lifeThumbTextRule: lifeThumbTextRule() })),
    thumbnailTextConfront: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaThumbTextA, { lifeThumbTextRule: lifeThumbTextRule() })),
    thumbnailTextReversal: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaThumbTextC, { lifeThumbTextRule: lifeThumbTextRule() })),
    thumbnailPrompt: z.string().describe(lifeThumbPromptB()),
    thumbnailPromptConfront: z.string().describe(lifeThumbPromptA()),
    thumbnailPromptReversal: z.string().describe(lifeThumbPromptC()),
    characterLook: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaCharacterLook)),
  });

  return schema;
}

/** Khối xu hướng ngách (mẫu tiêu đề, mẫu thumbnail) nối vào prompt meta. */
function trendBlock(trends: SeoTrendHints): string {
  const titles = trends.titlePatterns.join(PATTERN_SEPARATOR);
  const thumbnails = trends.thumbnailPatterns.join(PATTERN_SEPARATOR);
  const titleLine = trends.titlePatterns.length ? `${promptText(PipelinePromptKey.MetaTrendTitleLabel)}${titles}` : "";
  const thumbnailLine = trends.thumbnailPatterns.length ? `${promptText(PipelinePromptKey.MetaTrendThumbLabel)}${thumbnails}` : "";

  const head = promptText(PipelinePromptKey.MetaTrendHead);
  const block = `${head}${titleLine}${thumbnailLine}`;

  return block;
}

/** System + prompt gửi AI — tách ra để màn flow hiện lại đúng thứ đã gửi; xu hướng ngách (vidIQ) chỉ để tham khảo, không bắt chước nguyên văn. */
export function metaRequest(s: Series, c: Chapter, seo?: string | null, trends?: SeoTrendHints | null) {
  const keywords = seo ? promptText(PipelinePromptKey.MetaSeoBlock, { seo }) : "";
  const trendNote = trends ? trendBlock(trends) : "";
  if (isLifeStory(s)) {
    const promiseBlock = lifePromiseBlock(lifePromiseOf(c));
    const prompt = promptText(PipelinePromptKey.MetaLifeUser, { channelTitle: s.title, title: c.title, promiseBlock, outline: c.outline, body: c.content, keywords, trendNote, castRule: lifeThumbCastRule() });

    return { system: lifeMetaSystem(), prompt };
  }

  const system = promptText(PipelinePromptKey.MetaSystemXianxia);
  const bible = s.bible.slice(0, XIANXIA_BIBLE_CHARS);
  const prompt = promptText(PipelinePromptKey.MetaXianxiaUser, { title: s.title, premise: s.premise, bible, number: String(c.number), chapterTitle: c.title, body: c.content, keywords, trendNote });

  return { system, prompt };
}

/** Chuỗi nối các mẫu xu hướng trong prompt meta. */
const PATTERN_SEPARATOR = " | ";

/** Meta chuyện đời AI sinh ra. */
type LifeMeta = z.infer<ReturnType<typeof lifeMetaSchema>>;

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
const thumbNumberNote = (): string => promptText(PipelinePromptKey.MetaThumbNumberNote);

/** Lưu ý sinh lại khi chữ thumbnail nhắc vai vế ngoài lời hứa (#8: tiêu đề vợ–chồng nhưng thumbnail "MẸ ÉP TÁI HỢP"). */
function thumbPromiseNote(roles: readonly string[]): string {
  const allowed = roles.join(", ") || "đúng cặp quan hệ của tiêu đề";
  const note = promptText(PipelinePromptKey.MetaThumbPromiseNote, { allowed });

  return note;
}

/**
 * Meta chuyện đời: sinh lại tối đa 1 lần khi chữ thumbnail sai (số lệch hoặc vai vế ngoài lời hứa, gộp lưu ý), rồi máy sửa nốt — bỏ số sai, thay chữ lệch
 * vai bằng chữ đúng lời hứa — và khoá `title` = tiêu đề chương (render không chọn tiêu đề khác, AC-6/AC-7).
 */
async function lifeMeta(chapter: Chapter, gen: Omit<MetaGeneration<LifeMeta>, "prompt" | "schema">): Promise<LifeMeta> {
  const promise = lifePromiseOf(chapter);
  const facts = (title: string): LifeThumbFacts => ({ title, chapterTitle: chapter.title, outline: chapter.outline });
  const generate = (prompt: string) => generateMeta({ ...gen, schema: lifeMetaSchema(), prompt });
  const first = await generate(gen.request.prompt);
  const notes = [
    ...(thumbNumbersOk(first, facts(first.title)) ? [] : [thumbNumberNote()]),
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

  const meta = await generateMeta({ request, lessons, schema: metaSchema(), prompt: request.prompt });

  return meta;
}

/** Số ký tự đầu của mỗi đoạn truyện đưa vào danh sách cảnh. */
const SCENE_TEXT_CHARS = 600;

/** Danh sách cảnh đánh số, mỗi cảnh một đoạn cắt gọn. */
function numberedScenes(scenes: string[]): string {
  const lines = scenes.map((scene, index) => `${index + 1}. ${scene.slice(0, SCENE_TEXT_CHARS)}`);

  return lines.join("\n\n");
}

/** System + prompt nhờ AI viết prompt ảnh cho từng cảnh. */
export function scenesRequest(characterLook: string, scenes: string[], life = false) {
  const system = life ? lifeScenesSystem() : promptText(PipelinePromptKey.ImageScenesSystem);
  const prompt = promptText(PipelinePromptKey.ImageScenesUser, { characterLook, count: String(scenes.length), sceneLines: numberedScenes(scenes) });

  return { system, prompt };
}

/** Một cảnh do AI viết (có thể thiếu). */
type DraftedScene = { prompt: string; action: boolean; hero?: boolean } | undefined;

/** Ghép prompt AI viết với kiểu vẽ của thể loại (chuyện đời hoặc donghua, thêm cụm hành động khi là cảnh đánh nhau). */
function plannedScene(drafted: DraftedScene, characterLook: string, life: boolean) {
  const base = drafted?.prompt ?? characterLook;
  const actionStyle = drafted?.action ? promptText(PipelinePromptKey.ImageSceneActionStyle) : "";
  const prompt = life ? `${base}, ${lifeArtStyle()}` : `${base}, ${actionStyle}${artStyle()}`;

  return { prompt, action: Boolean(drafted?.action), hero: Boolean(drafted?.hero) };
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

  const planned = scenes.map((_, i) => plannedScene(out[i], characterLook, life));

  return planned;
}

/** Mô tả ngoại hình nhân vật chính (tiếng Anh) cho prompt ảnh — video chương nội bộ chỉ cần thứ này, không cần cả bộ SEO. */
export async function characterLookFor(s: Series) {
  const lookRule = isLifeStory(s) ? lifeLookRule() : promptText(PipelinePromptKey.ImageLookXianxiaRule);
  const system = promptText(PipelinePromptKey.ImageLookSystem);
  const bible = s.bible.slice(0, XIANXIA_BIBLE_CHARS);
  const prompt = promptText(PipelinePromptKey.ImageLookUser, { title: s.title, bible, lookRule });
  const field = promptText(PipelinePromptKey.ImageLookField);
  const schema = z.object({ characterLook: z.string().describe(field) });
  const look = await textProvider().generateJson({ system, prompt, schema, temperature: 0.2, tier: "cheap", job: "scene-prompts" });

  return look;
}
