import type { LifeElderReviewCopy } from "@/lib/story/life-elder-review-copy";
import { loadLifeMetaPlaybookSettings, nearestLifeMetaExamples, type LifeMetaPlaybook } from "@/lib/story/life-meta-playbook";
import { assembleLifePublication, composeLifePublication, lifeDescriptionShapeProblems, lifeTimestampLines, lifePublicTitleProblem, lifePublicationProblems, storedLifeTimestamps, type LifeMetadataChannel, type LifeTimestamp } from "@/lib/story/life-publication-meta";
import { LIFE_THUMB_SENTENCE_FIELD, LIFE_CAPTION_FIELDS, LIFE_PUBLIC_META_BASE_SYSTEM, LIFE_PUBLIC_META_SYSTEM, LIFE_PUBLIC_TITLE_ALTERNATIVES } from "@/lib/story/constants/life-publication.constant";
import { loadLifeMetadataChannel } from "@/lib/youtube";
import { LIFE_GENRE_TAGS } from "@/lib/story/constants/life-seo.constant";
import { lifeSummaryHookProblem } from "@/lib/story/life-seo";
import { z } from "zod";
import type { Chapter, Series, VideoMeta } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { SeoTrendHints } from "@/lib/trends";
import { hookTitleRule, noNameRule, thumbTextRule } from "@/lib/meta-rules";
import {
  isLifeStory, lifeArtStyle, lifeLookRule, lifeScenesSystem, lifeTitleRule,
} from "@/lib/story/life";
import { lifeThumbTextRule, lifeThumbCastField, lifeThumbPromptA, lifeThumbPromptB, lifeThumbPromptC } from "@/lib/story/life-thumb";

import { auditLifePublication, lifePublicationCopyOf, type LifePublicationCopy } from "./life-publication-audit";
import { FACT_FIX_ROUNDS } from "@/lib/story/fact-check";
import { LifePublicationAuditScope } from "@/lib/story/enums/LifePublicationAuditScope.enum";
import { LifePublicationField } from "@/lib/story/enums/LifePublicationField.enum";
import { elderThumbnailCaptionIssues, lifeThumbnailCaptionIssues, storedElderCaptionIssues } from "./life-thumb-overlay";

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
export function lifeMetaSchema(playbook: LifeMetaPlaybook, elderAudience = false) {
  const captionRule = elderAudience ? lifeThumbTextRule() : LIFE_THUMB_SENTENCE_FIELD;
  const schema = metaSchema().omit({ thumbnailText: true, thumbnailPrompt: true, characterLook: true }).extend({
    title: z.string().describe(playbook.titleRules),
    description: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaDescription)),
    titleAlternatives: z.array(z.string()).describe(LIFE_PUBLIC_TITLE_ALTERNATIVES),
    tags: z.array(z.string()).describe(promptText(PipelinePromptKey.MetaLifeSchemaTags)),
    shortTitle: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaShortTitle, { lifeTitleRule: lifeTitleRule(elderAudience) })),
    shortScript: z.string().describe(promptText(PipelinePromptKey.MetaLifeSchemaShortScript)),
    thumbnailCast: z.string().describe(lifeThumbCastField()),
    thumbnailText: z.string().describe(`Phương án B. ${captionRule}`),
    thumbnailTextConfront: z.string().describe(`Phương án A. ${captionRule}`),
    thumbnailTextReversal: z.string().describe(`Phương án C. ${captionRule}`),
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

/** Nguồn truyện và dữ liệu biên tập dùng chung cho prompt và bước sinh metadata. */
interface VideoMetadataRequest {
  /** Bộ truyện xác định thể loại và kênh. */
  series: Series;
  /** Bản ghi gốc của truyện được phát hành. */
  chapter: Chapter;
  /** Từ khoá tìm kiếm đo được. */
  seo?: string | null;
  /** Mẫu xu hướng của ngách. */
  trends?: SeoTrendHints | null;
  /** Bản học, kênh và mốc công khai. */
  publication?: LifePublicationContext;
}

/** System + prompt gửi AI — tách ra để màn flow hiện lại đúng thứ đã gửi; xu hướng ngách (vidIQ) chỉ để tham khảo, không bắt chước nguyên văn. */
export function metaRequest({ series: s, chapter: c, seo, trends, publication }: VideoMetadataRequest) {
  if (isLifeStory(s)) {
    if (!publication) {
      throw new Error("Thiếu ngữ cảnh xuất bản khi dựng prompt metadata truyện đời.");
    }

    const { playbook } = publication;
    const examples = nearestLifeMetaExamples({ playbook, topic: c.content });
    const currentPublishedTitle = publication.publishedTitle;
    const retainedCaptions = publication.publishedCaptions;
    const prompt = JSON.stringify({
      channelTitle: s.title, sourceStory: c.content,
      styleReferences: { titleRules: playbook.titleRules, descriptionRules: playbook.descriptionRules, audienceTags: playbook.audienceTags, thumbnailRules: playbook.thumbnailRules, examples },
      currentPublishedTitle, retainedCaptions, reviewedCopy: publication.reviewedCopy,
      keywords: seo, trends,
    });
    const freshElderCopy = c.elderProfile && currentPublishedTitle === undefined;
    const system = freshElderCopy ? [LIFE_PUBLIC_META_BASE_SYSTEM, lifeTitleRule(true), lifeThumbTextRule()].join("\n") : LIFE_PUBLIC_META_SYSTEM;

    return { system, prompt };
  }

  const keywords = seo ? promptText(PipelinePromptKey.MetaSeoBlock, { seo }) : "";
  const trendNote = trends ? trendBlock(trends) : "";
  const system = promptText(PipelinePromptKey.MetaSystemXianxia);
  const bible = s.bible.slice(0, XIANXIA_BIBLE_CHARS);
  const prompt = promptText(PipelinePromptKey.MetaXianxiaUser, { title: s.title, premise: s.premise, bible, number: String(c.number), chapterTitle: c.title, body: c.content, keywords, trendNote });

  return { system, prompt };
}

/** Chuỗi nối các mẫu xu hướng trong prompt meta. */
const PATTERN_SEPARATOR = " | ";

/** Meta chuyện đời AI sinh ra. */
type LifeMeta = z.infer<ReturnType<typeof lifeMetaSchema>>;

/** Metadata chuyện đời kèm lỗi kiểm định còn lại khi hết lượt sửa. */
interface LifeMetaOutcome {
  /** Lỗi kiểm định chưa sửa hết; thiếu khi metadata đạt. Có giá trị thì video phải giữ chờ chủ kênh. */
  metadataIssues?: string[];
}

/** Một lượt sinh metadata đã chấm: bản nháp và số lỗi còn lại. */
interface LifeMetaAttempt {
  /** Bản nháp của lượt này, tiêu đề đã thay bằng tiêu đề chương nếu tiêu đề AI bị chấm sai. */
  draft: LifeMeta;
  /** Lỗi kiểm định của lượt này. */
  issues: string[];
}

/**
 * Chọn lượt ít lỗi nhất; hoà thì lấy lượt sau vì đã được sửa theo lỗi trước.
 * @param attempts - Các lượt đã chấm, có ít nhất một lượt.
 * @returns Lượt tốt nhất.
 */
function bestLifeMetaAttempt(attempts: readonly LifeMetaAttempt[]): LifeMetaAttempt {
  const best = attempts.reduce((current, next) => (next.issues.length <= current.issues.length ? next : current));

  return best;
}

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

/** Bản học và thông tin kênh cho metadata công khai của một video. */
export interface LifePublicationContext {
  /** Quy tắc và ví dụ đã thu từ đối thủ. */
  playbook: LifeMetaPlaybook;
  /** Cụm khán giả bổ sung từ bản seed khi đã có bản học. */
  fallbackAudienceTags?: readonly string[];
  /** Danh tính kênh đã cấu hình. */
  channel: LifeMetadataChannel;
  /** Các mốc thời gian đã đo hoặc đã công bố. */
  timestamps?: readonly LifeTimestamp[];
  /** Tiêu đề có thumbnail đã đăng, giữ nguyên khi chỉ làm lại SEO. */
  publishedTitle?: string;
  /** Title, introduction and captions accepted together by the owner. */
  reviewedCopy?: LifeElderReviewCopy;
  /** Chữ của ảnh đã phát hành, phải kiểm đúng bản giữ lại khi chỉ sửa SEO. */
  publishedCaptions?: Partial<Pick<LifePublicationCopy, "thumbnailText" | "thumbnailTextConfront" | "thumbnailTextReversal">>;
}

/** Nạp metadata và quy tắc từ đúng kênh cho cả lượt render và lượt biên tập lại. */
export async function loadLifePublicationContext(channelKey: string): Promise<LifePublicationContext> {
  const [settings, channel] = await Promise.all([loadLifeMetaPlaybookSettings(), loadLifeMetadataChannel(channelKey)]);
  return { ...settings, channel };
}

/** Các bản ghi gốc và cấu hình xuất bản dùng trong một vòng biên tập. */
interface LifeMetaGeneration {
  /** Lời kể và các ghi chú biên tập của chương. */
  chapter: Chapter;
  /** Request gốc và bài học của vai SEO. */
  generation: Omit<MetaGeneration<LifeMeta>, "prompt" | "schema">;
  /** Kênh, quy tắc và nội dung đã xuất bản cần giữ lại. */
  context: LifePublicationContext;
}

/** Lỗi cấu trúc của chữ trên ảnh đã đăng không thể sửa bằng lượt viết lại metadata. */
function retainedLifeCaptionProblems(captions: LifePublicationContext["publishedCaptions"], elderAudience: boolean): string[] {
  const problems: string[] = [];
  for (const field of LIFE_CAPTION_FIELDS) {
    const text = captions?.[field];
    if (text?.trim()) {
      const issues = elderAudience ? storedElderCaptionIssues(text) : lifeThumbnailCaptionIssues(text);
      problems.push(...issues);
    }
  }

  return problems;
}

/**
 * Kiểm đúng các trường được dùng; tiêu đề lỗi được mở khoá, caption cũ sai thì dừng.
 * Hết lượt sửa vẫn còn lỗi thì trả bản tốt nhất kèm `metadataIssues` để video giữ chờ chủ kênh.
 * @param input - Chương, cấu hình sinh và ngữ cảnh phát hành.
 * @returns Metadata đã kiểm, hoặc bản tốt nhất kèm lỗi còn lại.
 */
async function lifeMeta({ chapter, generation: gen, context }: LifeMetaGeneration): Promise<LifeMeta & LifeMetaOutcome & Pick<VideoMeta, "lifePublicationAudit">> {
  const story = chapter.content;
  if (!story.trim()) {
    throw new Error("Không có chapter.content để kiểm định metadata.");
  }

  const immutableCaptionProblems = retainedLifeCaptionProblems(context.publishedCaptions, Boolean(chapter.elderProfile));
  if (immutableCaptionProblems.length) {
    throw new Error(`Chữ trên ảnh hiện tại không đạt; chạy lifethumbs trước rồi thử lại SEO. ${immutableCaptionProblems.join(" ")}`);
  }

  const knownCaptionFields = LIFE_CAPTION_FIELDS.filter(field => Boolean(context.publishedCaptions?.[field]));
  const isRefresh = context.publishedCaptions !== undefined;
  const captionFields = isRefresh ? knownCaptionFields : LIFE_CAPTION_FIELDS;
  const fields: LifePublicationField[] = [LifePublicationField.Title, LifePublicationField.Description, ...captionFields];
  const publishedTitleIssue = context.publishedTitle ? lifePublicTitleProblem({ title: context.publishedTitle, story }) : undefined;
  const unlockedFields = new Set<LifePublicationField>();
  if (publishedTitleIssue) {
    unlockedFields.add(LifePublicationField.Title);
  }

  const timestamps = [...context.timestamps ?? []];
  const publication = { story, genreTags: LIFE_GENRE_TAGS, channel: context.channel, timestamps };
  const schema = lifeMetaSchema(context.playbook, Boolean(chapter.elderProfile));
  const notes: string[] = [];
  const attemptedCopies: Partial<LifePublicationCopy>[] = [];
  const attempts: LifeMetaAttempt[] = [];
  for (let attempt = 0; attempt <= FACT_FIX_ROUNDS; attempt += 1) {
    const correction = notes.length ? `Viết lại bản công khai trước theo lỗi kiểm định:\n${JSON.stringify({ previousFinalCopy: attemptedCopies.at(-1), issues: notes })}` : "";
    const prompt = [gen.request.prompt, correction].filter(Boolean).join("\n\n");
    const generated = await generateMeta({ ...gen, schema, prompt });
    const keepPublishedTitle = context.publishedTitle !== undefined && !unlockedFields.has(LifePublicationField.Title);
    const currentTitle = context.publishedTitle ?? generated.title;
    const title = keepPublishedTitle ? currentTitle : generated.title;
    const draft = { ...generated, ...context.publishedCaptions, title, ...context.reviewedCopy };
    const captions = captionFields.map(field => draft[field]);
    const freshElderCaptions = chapter.elderProfile && !isRefresh;
    const validateCaption = freshElderCaptions ? elderThumbnailCaptionIssues : lifeThumbnailCaptionIssues;
    const captionIssues = isRefresh ? [] : captions.flatMap(validateCaption);
    const reviewedShapeIssues = context.reviewedCopy ? lifeDescriptionShapeProblems({ ...publication, draft }) : [];
    if (reviewedShapeIssues.length) {
      throw new Error(`Bản chủ kênh đã duyệt không đạt khuôn mô tả: ${reviewedShapeIssues.join(" ")}`);
    }

    const hookIssue = context.reviewedCopy ? undefined : lifeSummaryHookProblem(draft.description);
    const publicationIssues = [...lifePublicationProblems({ ...publication, draft }), ...(hookIssue ? [hookIssue] : [])];
    const timestampLabels = lifeTimestampLines(timestamps);
    const auditFields = timestampLabels ? [...fields, LifePublicationField.TimestampLabels] : fields;
    const auditDraft = lifePublicationCopyOf({ draft: { ...draft, timestampLabels }, fields: auditFields });
    const previousFinalCopy = lifePublicationCopyOf({ draft, fields });
    attemptedCopies.push(previousFinalCopy);
    const auditIssues = await auditLifePublication({ story, draft: auditDraft, fields: auditFields });
    if (context.reviewedCopy && auditIssues.length) {
      throw new Error(`Bản chủ kênh đã duyệt không qua kiểm định: ${auditIssues.join(" ")}`);
    }

    const immutableFieldIssues = auditIssues.filter(issue => captionFields.some(field => issue.startsWith(`${field}:`)));
    const immutableIssue = isRefresh && immutableFieldIssues.length > 0;
    if (immutableIssue) {
      throw new Error(`Chữ trên ảnh hiện tại sai nguồn; chạy lifethumbs trước rồi thử lại SEO. ${auditIssues.join(" ")}`);
    }

    notes.splice(0, notes.length, ...publicationIssues, ...captionIssues, ...auditIssues);
    if (auditIssues.some(issue => issue.startsWith(`${LifePublicationField.Title}:`))) {
      unlockedFields.add(LifePublicationField.Title);
    }

    if (auditIssues.some(issue => issue.startsWith(`${LifePublicationField.TimestampLabels}:`))) {
      const neutralMarks = timestamps.map((mark, index) => ({ start: mark.start, title: `Phần ${index + 1}` }));
      timestamps.splice(0, timestamps.length, ...neutralMarks);
    }

    const aiTitleFailed = Boolean(lifePublicTitleProblem({ title: draft.title, story })) || auditIssues.some(issue => issue.startsWith(`${LifePublicationField.Title}:`));
    const attemptDraft = aiTitleFailed ? { ...draft, title: chapter.title } : draft;
    attempts.push({ draft: attemptDraft, issues: [...notes] });

    if (!notes.length) {
      const publicMeta = composeLifePublication({ ...publication, draft });
      const allCaptionsKnown = captionFields.length === LIFE_CAPTION_FIELDS.length;
      const lifePublicationAudit = allCaptionsKnown ? { status: "passed" as const, scope: LifePublicationAuditScope.Publication } : undefined;
      const audited = { ...draft, ...publicMeta, lifePublicationAudit };

      return audited;
    }
  }

  const best = bestLifeMetaAttempt(attempts);
  const fallbackMeta = assembleLifePublication({ ...publication, draft: best.draft });

  return { ...best.draft, ...fallbackMeta, metadataIssues: best.issues, lifePublicationAudit: undefined };
}

/**
 * Sinh metadata YouTube theo thể loại và hồ sơ kênh phát hành.
 * @param source - Truyện, chương và ngữ cảnh phát hành.
 * @returns Metadata; chuyện đời có thể kèm `metadataIssues` khi chưa đạt kiểm định.
 */
export async function videoMeta(source: VideoMetadataRequest): Promise<z.infer<ReturnType<typeof metaSchema>> & Partial<LifeMeta> & LifeMetaOutcome & Pick<VideoMeta, "lifePublicationAudit">> {
  const { series: s, chapter: c } = source;
  const lessons = await lessonsFor({ role: "seo", channel: s.channel });
  if (isLifeStory(s)) {
    const context = source.publication ?? await loadLifePublicationContext(s.channel);
    const request = metaRequest({ ...source, publication: context });
    return lifeMeta({ chapter: c, generation: { request, lessons }, context });
  }
  const request = metaRequest(source);

  const meta = await generateMeta({ request, lessons, schema: metaSchema(), prompt: request.prompt });

  return meta;
}

/** Đầu vào tái biên tập một video đã có mốc dựng và ghi công nhạc. */
interface RefreshLifeMetadataInput {
  /** Bộ truyện xác định thể loại và kênh. */
  series: Series;
  /** Bản ghi gốc của truyện được phát hành. */
  chapter: Chapter;
  /** Metadata giữ mốc và ghi công của lần phát hành trước. */
  existing: VideoMeta;
}

/** Dùng cùng bộ sinh với render, giữ mốc thật, ghi công và thông tin bản dựng cũ. */
export async function refreshLifeMetadata({ series, chapter, existing }: RefreshLifeMetadataInput): Promise<VideoMeta> {
  const context = await loadLifePublicationContext(series.channel);
  const timestamps = storedLifeTimestamps(existing.description);
  const immutableCaptionProblems = retainedLifeCaptionProblems(existing, Boolean(chapter.elderProfile));
  if (immutableCaptionProblems.length) {
    throw new Error(`Chữ trên ảnh hiện tại không đạt; chạy lifethumbs trước rồi thử lại SEO. ${immutableCaptionProblems.join(" ")}`);
  }

  const knownFields = LIFE_CAPTION_FIELDS.filter(field => Boolean(existing[field]?.trim()));
  const publishedCaptions = lifePublicationCopyOf({ draft: existing, fields: knownFields });
  if (knownFields.length) {
    const issues = await auditLifePublication({ story: chapter.content, draft: publishedCaptions, fields: knownFields });
    if (issues.length) {
      throw new Error(`Chữ trên ảnh hiện tại sai nguồn; chạy lifethumbs trước rồi thử lại SEO. ${issues.join(" ")}`);
    }
  }

  const generated = await videoMeta({ series, chapter, publication: { ...context, timestamps, publishedTitle: existing.title, publishedCaptions } });
  const credit = existing.description.match(/(?:^|\n\n)(Nhạc nền:[\s\S]*)$/u)?.[1];
  const description = [generated.description, credit].filter(Boolean).join("\n\n");
  const seo = existing.seo ? { keywords: existing.seo.keywords } : undefined;

  return {
    ...existing, lifePublicationAudit: generated.lifePublicationAudit, lifeMetadataVersion: context.playbook.version, title: generated.title, description, tags: generated.tags, seo,
    shortTitle: generated.shortTitle, shortDescription: generated.shortDescription,
  };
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
