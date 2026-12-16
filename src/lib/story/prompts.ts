import { z } from "zod";
import type { Chapter, Series } from "@/db/schema";
import { isLifeStory, lifeChapterPrompt, lifeContinueTask, lifeOutlinePrompt } from "./life";
import type { LifeAvoid } from "./life-anti-template";
import { currentLifeBible, lifeBibleText } from "./life-bible";
import { historyChapterPrompt, historyContinueTask, historyOutlinePrompt, isHistoryStory } from "./history";
import { dossierText } from "./dossier";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";

/** Số chương gần nhất đưa nguyên tóm tắt vào prompt; xa hơn thì bỏ để prompt không phình. */
export const RECENT_SUMMARY_WINDOW = 15;

/** Phần của chương trước mà prompt dùng làm trí nhớ — đủ để không phải kéo cả nội dung chương về. */
export type RecalledChapter = Pick<Chapter, "number" | "title" | "summary">;

/** Luật 300 từ đầu chương tiên hiệp (đọc từ kho prompt); biên tập viên AI (editor.ts) chấm đúng danh sách này. */
export function openingRules(): string[] {
  return promptList(StoryPromptKey.XianxiaOpeningRules);
}

/** Giọng kể ngôi thứ nhất "ta" của kênh tiên hiệp (đọc từ kho prompt). */
export function firstPersonStyle(): string {
  return promptText(StoryPromptKey.XianxiaFirstPersonStyle);
}

/** Dấu nối các luật khi ghép thành danh sách gạch đầu dòng trong prompt. */
const RULE_SEPARATOR = "\n- ";

/** Số chương đầu tạo nên tập 1 (~1 giờ đầu), nơi áp luật giờ đầu. */
export const FIRST_HOUR_CHAPTERS = 3;

/** Luật tập 1 (đọc từ kho prompt). */
export function firstHourRules(): string[] {
  return promptList(StoryPromptKey.XianxiaFirstHourRules);
}

/** Khối luật tập 1 cho các chương `numbers` thuộc giờ đầu; rỗng khi không có chương nào. */
function firstHourBlock(numbers: number[]): string {
  if (!numbers.length) {
    return "";
  }

  const chapters = numbers.join(", ");
  const rules = firstHourRules().join(RULE_SEPARATOR);
  const firstHourText = promptText(StoryPromptKey.XianxiaFirstHourBlock, { chapters, rules });

  return firstHourText;
}

/** System prompt người viết truyện tiên hiệp, ghép luật mở đầu chương. */
function writerSystem(): string {
  const rules = openingRules().join(RULE_SEPARATOR);

  return promptText(StoryPromptKey.XianxiaWriterSystem, { opening_rules: rules });
}

export const bibleSchema = z.object({
  title: z.string().describe("Tên truyện hấp dẫn, 3–8 chữ"),
  premise: z.string().describe("Tóm tắt cốt truyện 3–5 câu"),
  bible: z
    .string()
    .describe("Story bible: nhân vật chính/phụ/phản diện, hệ thống cảnh giới, thế lực, bối cảnh, tuyến truyện lớn"),
  style: z.string().describe("Giọng văn, ngôi kể, nhịp truyện"),
});
export type BibleDraft = z.infer<typeof bibleSchema>;

/** Khung cấu trúc học từ các bộ hit, chỉ lấy mô-típ chung (đọc từ kho prompt). */
export function hitFormula(): string {
  return promptText(StoryPromptKey.XianxiaHitFormula);
}

/** Prompt thiết kế story bible từ ý tưởng và thể loại. */
export function biblePrompt(idea: string, genre: string) {
  const formula = hitFormula();
  const prompt = promptText(StoryPromptKey.XianxiaBiblePrompt, { idea, genre, hit_formula: formula });

  return { system: writerSystem(), prompt };
}

export const outlineSchema = z.object({
  chapters: z
    .array(
      z.object({
        title: z.string(),
        outline: z.string().describe("Dàn ý 4–8 gạch đầu dòng: diễn biến chính, xung đột, cliffhanger cuối chương"),
      }),
    )
    .min(1),
});
export type OutlineDraft = z.infer<typeof outlineSchema>;

/** Chương mở tập trong khoảng dàn ý (tập k chương; khớp isEpisodeOpener khi các tập bắt đầu ở chương 1 + bội k). */
export function openerLine(s: Pick<Series, "episodeChapters">, startAt: number, count: number) {
  const k = s.episodeChapters;
  if (k <= 0) {
    return "";
  }

  const openers = Array.from({ length: count }, (_, i) => startAt + i).filter((n) => (n - 1) % k === 0);
  if (!openers.length) {
    return "";
  }

  const chapters = openers.join(", ");
  const openerText = promptText(StoryPromptKey.XianxiaOpenerLine, { chapters });

  return openerText;
}

/** `trends`: đoạn xu hướng khán giả hiện tại (trendsBrief) — có thì lồng vào, không có thì dàn ý như cũ. */
export function outlinePrompt(s: Series, previous: Chapter[], count: number, trends?: string | null) {
  if (isLifeStory(s)) return lifeOutlinePrompt(s, previous, count);
  if (isHistoryStory(s)) return historyOutlinePrompt(s, previous, count);
  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  const endAt = startAt + count - 1;
  const context = storyContext(s, previous);
  const opener = openerLine(s, startAt, count);
  const firstHourNumbers = Array.from({ length: count }, (_, i) => startAt + i).filter((n) => n <= FIRST_HOUR_CHAPTERS);
  const firstHour = firstHourBlock(firstHourNumbers);
  const trendsBlock = trends ? trendsBlockText(trends) : "";
  const outlineText = promptText(StoryPromptKey.XianxiaOutlinePrompt, { story_context: context, count: String(count), start_at: String(startAt), end_at: String(endAt), opener_line: opener, first_hour_block: firstHour, trends_block: trendsBlock });

  return { system: writerSystem(), prompt: outlineText };
}

/** Đoạn xu hướng khán giả lồng vào cuối dàn ý. */
function trendsBlockText(trends: string): string {
  const trendsText = promptText(StoryPromptKey.XianxiaOutlineTrends, { trends });

  return trendsText;
}

/** Chương dài (≥ ngần này từ) phải viết nhiều lượt: AI một lần chỉ ra được ~3000–4000 từ. */
export const LONG_CHAPTER_WORDS = 5000;
/** Mỗi lượt "viết tiếp" thêm tối đa ngần này từ (chương dài) — lượt dài hơn AI hay tóm tắt, lặp, kết sớm. */
const PART_WORDS = 3000;
/** Số từ tối thiểu của một lượt viết tiếp. */
const MIN_CONTINUE_WORDS = 500;
export const isLongChapter = (targetWords: number) => targetWords >= LONG_CHAPTER_WORDS;
/** Số lượt "viết tiếp" tối đa tới khi đủ ~80% độ dài mục tiêu. */
/** Bậc độ dài (từ cao xuống thấp) → số lượt viết tiếp tối đa; chuyện đời 25.000 từ cần lượt đầu + ~9 lượt tiếp (~2.750 từ/lượt), chừa chỗ cho lượt AI viết hụt. */
const CONTINUE_TIERS = [
  { minWords: 20000, continues: 10 },
  { minWords: 15000, continues: 7 },
  { minWords: LONG_CHAPTER_WORDS, continues: 5 },
] as const;
/** Số lượt viết tiếp của chương ngắn. */
const SHORT_CHAPTER_CONTINUES = 2;
/** Số lượt "viết tiếp" tối đa theo độ dài mục tiêu; chuyện đời 25.000 từ được 10 lượt. */
export const maxContinues = (targetWords: number) => CONTINUE_TIERS.find(tier => targetWords >= tier.minWords)?.continues ?? SHORT_CHAPTER_CONTINUES;

/** Tuỳ chọn dựng prompt viết chương. */
export type ChapterPromptOptions = { partial?: boolean; lifeAvoid?: LifeAvoid };

/** Hồ sơ truyện còn hiệu lực của chương (đúng tiêu đề + dàn ý hiện tại) dạng chữ cho prompt; chưa có thì undefined. */
function lifeBibleTextOf(chapter: Chapter): string | undefined {
  const bible = currentLifeBible(chapter);
  return bible ? lifeBibleText(bible) : undefined;
}

/**
 * `partial`: chương dài viết nhiều lượt — lượt đầu chỉ viết phần mở đầu, chưa kết chương.
 * `lifeAvoid`: chuyện đời — đồ vật + câu mở đầu các truyện gần đây (service đọc DB) để không lặp.
 */
export function chapterPrompt(s: Series, previous: RecalledChapter[], chapter: Chapter, opts: ChapterPromptOptions = {}) {
  // Chuyện đời: mỗi chương một truyện độc lập — không cần trí nhớ các chương trước (chỉ cần biết cái gì đã dùng để không lặp).
  if (isLifeStory(s)) return lifeChapterPrompt(s, chapter, opts.lifeAvoid, lifeBibleTextOf(chapter));
  // Lịch sử: hồ sơ do service gom trước lượt đầu (chưa có thì prompt nói rõ — bản thủ công vẫn xem được).
  if (isHistoryStory(s)) return historyChapterPrompt(s, chapter, chapter.dossier ? dossierText(chapter.dossier) : "(chưa gom hồ sơ tư liệu)");
  const long = isLongChapter(s.targetWords);
  const length = chapterLengthText({ targetWords: s.targetWords, partial: Boolean(opts.partial) });
  const sceneSplitKey = long ? StoryPromptKey.XianxiaScenesLong : StoryPromptKey.XianxiaScenesShort;
  const sceneSplit = promptText(sceneSplitKey);
  const context = storyContext(s, previous);
  const { number, title, outline } = chapter;
  const firstHourSuffix = chapter.number <= FIRST_HOUR_CHAPTERS ? `\n\n${firstHourBlock([chapter.number])}` : "";
  const style = s.style || promptText(StoryPromptKey.XianxiaDefaultStyle);
  const system = chapterSystemText({ writer: writerSystem(), style });
  const chapterText = promptText(StoryPromptKey.XianxiaChapterPrompt, { story_context: context, number: String(number), title, outline, length, scene_split: sceneSplit, first_hour_suffix: firstHourSuffix });

  return { system, prompt: chapterText };
}

/** Đầu vào dựng đoạn độ dài của prompt chương. */
type ChapterLengthInput = {
  /** Số từ mục tiêu của chương. */
  targetWords: number;
  /** Lượt đầu của chương dài viết nhiều lượt. */
  partial: boolean;
};

/** Dòng độ dài trong prompt chương: chương ngắn một dòng, chương dài thêm dặn viết nhiều lượt khi `partial`. */
function chapterLengthText({ targetWords, partial }: ChapterLengthInput): string {
  if (!isLongChapter(targetWords)) {
    const shortText = promptText(StoryPromptKey.XianxiaLengthShort, { words: String(targetWords) });

    return shortText;
  }

  const longText = promptText(StoryPromptKey.XianxiaLengthLong, { words: String(targetWords) });
  if (!partial) {
    return longText;
  }

  const partialText = promptText(StoryPromptKey.XianxiaLengthPartial, { part_words: String(PART_WORDS) });

  return `${longText}${partialText}`;
}


/** Đầu vào dựng system prompt chương tiên hiệp. */
type ChapterSystemInput = {
  /** System prompt người viết. */
  writer: string;
  /** Giọng văn của bộ. */
  style: string;
};

/** System prompt chương tiên hiệp: luật người viết cộng giọng văn của bộ. */
function chapterSystemText({ writer, style }: ChapterSystemInput): string {
  const systemText = promptText(StoryPromptKey.XianxiaChapterSystem, { writer_system: writer, style });

  return systemText;
}

/** Cặp system + prompt gửi AI. */
export type PromptPair = { system: string; prompt: string };

/** Viết tiếp kịch bản lịch sử: ghép phần đã viết + nhiệm vụ lượt kế (hồ sơ đã nằm trong `base`). */
export function historyContinuePrompt(base: PromptPair, written: string, targetWords: number): PromptPair {
  const words = wordCount(written);
  const task = historyContinueTask(words, targetWords);
  const basePrompt = base.prompt;
  const continueText = promptText(StoryPromptKey.HistoryContinuePrompt, { base_prompt: basePrompt, words: String(words), written, task });

  return { system: base.system, prompt: continueText };
}

/** Prompt viết tiếp một chương: nhiệm vụ theo thể loại và độ dài còn thiếu, ghép sau phần đã viết. */
export function continuePrompt(base: { system: string; prompt: string }, written: string, targetWords: number, life = false) {
  const words = wordCount(written);
  const basePrompt = base.prompt;
  // Chuyện đời (~1 tiếng): viết từng hồi, lượt cuối đi tới kết trọn vẹn, không cliffhanger.
  if (life) {
    const lifeTask = lifeContinueTask(words, targetWords);
    const lifeText = promptText(StoryPromptKey.StoryContinueLife, { base_prompt: basePrompt, words: String(words), written, task: lifeTask });

    return { system: base.system, prompt: lifeText };
  }

  const remaining = Math.max(targetWords - words, MIN_CONTINUE_WORDS);
  // Chương dài: còn nhiều thì chỉ viết 1 phần rồi dừng giữa mạch; phần cuối mới đi hết dàn ý + cliffhanger.
  const more = isLongChapter(targetWords) && remaining > PART_WORDS + MIN_CONTINUE_WORDS;
  const task = more ? continueMoreTask() : continueFinishTask(remaining);
  const continueText = promptText(StoryPromptKey.XianxiaContinuePrompt, { base_prompt: basePrompt, words: String(words), written, task });

  return { system: base.system, prompt: continueText };
}

/** Nhiệm vụ viết tiếp khi chương còn nhiều: viết thêm một phần rồi dừng giữa mạch. */
function continueMoreTask(): string {
  const moreText = promptText(StoryPromptKey.XianxiaContinueMore, { part_words: String(PART_WORDS) });

  return moreText;
}

/** Nhiệm vụ viết tiếp khi sắp xong: đi hết dàn ý và kết bằng cliffhanger. */
function continueFinishTask(remaining: number): string {
  const finishText = promptText(StoryPromptKey.XianxiaContinueFinish, { remaining: String(remaining) });

  return finishText;
}

const normalizeParagraph = (p: string) => p.toLowerCase().replace(/\s+/g, " ").trim();

/** Bỏ các đoạn trong phần mới đã có nguyên văn ở phần trước (AI viết tiếp hay chép lại đoạn cuối). Đoạn ngắn (thoại) giữ nguyên. */
export function dropRepeatedParagraphs(written: string, part: string) {
  const seen = new Set(written.split(/\n{2,}/).map(normalizeParagraph).filter((p) => p.length >= 60));
  return part
    .split(/\n{2,}/)
    .filter((p) => !seen.has(normalizeParagraph(p)))
    .join("\n\n")
    .trim();
}

export function wordCount(text: string) {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Prompt tóm tắt chương làm trí nhớ cho các chương sau. */
export function summaryPrompt(chapter: Pick<Chapter, "number" | "title">, content: string) {
  const { number, title } = chapter;
  const systemText = promptText(StoryPromptKey.StorySummarySystem);
  const summaryText = promptText(StoryPromptKey.StorySummaryPrompt, { number: String(number), title, content });

  return { system: systemText, prompt: summaryText };
}

/** Bối cảnh chung cho mọi prompt: bible + tóm tắt các chương đã viết gần nhất. */
export function storyContext(s: Series, previous: RecalledChapter[]) {
  const recentSummaries = previous.filter((c) => c.summary).slice(-RECENT_SUMMARY_WINDOW);
  const recalledLines = recentSummaries.map(recalledLine);
  const recalledText = recalledLines.join("\n");
  const recalled = recalledText || promptText(StoryPromptKey.StoryContextEmpty);
  const { title, genre, premise, bible } = s;

  return promptText(StoryPromptKey.StoryContext, { title, genre, premise, bible, recalled });
}

/** Dòng tóm tắt một chương đã viết trong phần diễn biến của bối cảnh. */
function recalledLine(chapter: RecalledChapter): string {
  const { number, title } = chapter;
  const summary = chapter.summary ?? "";

  return promptText(StoryPromptKey.StoryContextRecalledLine, { number: String(number), title, summary });
}
