import type { Chapter, Series } from "@/db/schema";
import * as metaRulesModule from "@/lib/meta-rules";
import * as editorModule from "@/lib/story/editor";
import { critiqueScriptPrompt, reviewPrompt, reviseScriptPrompt, rewriteOpeningPrompt, type OpeningCheck } from "@/lib/story/editor";
import { factCheckPrompt, referenceMentionIssues } from "@/lib/story/fact-check";
import * as historyModule from "@/lib/story/history";
import { historyChapterPrompt, historyContinueTask, historyOutlinePrompt, historyWriterSystem, isSensitiveTopic } from "@/lib/story/history";
import * as promptsModule from "@/lib/story/prompts";
import { biblePrompt, chapterPrompt, continuePrompt, historyContinuePrompt, outlinePrompt, summaryPrompt } from "@/lib/story/prompts";
import { storyboardPrompt } from "@/lib/story/storyboard";
import * as systemModule from "@/lib/story/system";
import * as tropesModule from "@/lib/story/tropes";
import { joinGolden, type GoldenCase } from "./golden-case";
import { legacySourceValue, legacyValue } from "./legacy-access";

/** Mục tiêu độ dài chương ngắn (từ). */
const SHORT_TARGET_WORDS = 3000;
/** Mục tiêu độ dài chương rất dài (từ). */
const LONG_TARGET_WORDS = 17000;
/** Độ dài kịch bản lịch sử (từ). */
const HISTORY_TARGET = 15500;
/** Số từ đã viết giữa kịch bản lịch sử. */
const HISTORY_WRITTEN_MIDDLE = 5000;
/** Số từ đã viết gần cuối kịch bản lịch sử. */
const HISTORY_WRITTEN_LATE = 14000;
/** Số chương tập một và mốc chương dưới giờ đầu. */
const FIRST_HOUR_COUNT = 4;
/** Số chương dàn ý đợt sau. */
const LATER_OUTLINE_COUNT = 3;
/** Chương thuộc giờ đầu. */
const CHAPTER_FIRST_HOUR = 2;
/** Chương ngoài giờ đầu, truyện dài. */
const CHAPTER_LATER = 9;
/** Chương ngoài giờ đầu thứ hai. */
const CHAPTER_LATER_ALT = 10;
/** Mục tiêu viết tiếp rất ngắn. */
const CONTINUE_MID_TARGET = 6000;

/** Văn bản thử đã viết. */
const WRITTEN_TEXT = "một hai ba";
/** Đoạn mở đầu thử. */
const OPENING_TEXT = "đoạn mở đầu thử";
/** Hồ sơ tư liệu thử. */
const DOSSIER_TEXT = "hồ sơ thử";
/** Kịch bản một câu. */
const ONE_SENTENCE = "Câu một.";
/** Ghi chú thử của góp ý. */
const NOTE_TEXT = "ghi chú";
/** Tên hằng và hàm của bộ luật mở đầu tiên hiệp. */
const XIANXIA_CHECK_NAMES = { constName: "XIANXIA_OPENING_CHECK", functionName: "xianxiaOpeningCheck" };

/** Bộ truyện tiên hiệp giả để dựng prompt. */
const XIANXIA_SERIES = {
  title: "Truyện thử",
  genre: "Tiên hiệp",
  premise: "Tiền đề thử",
  bible: "Bible thử",
  style: "",
  targetWords: SHORT_TARGET_WORDS,
  episodeChapters: LATER_OUTLINE_COUNT,
} as unknown as Series;

/** Bộ truyện tiên hiệp giả có chương dài. */
const LONG_SERIES = { ...XIANXIA_SERIES, targetWords: LONG_TARGET_WORDS, style: "Giọng thử" } as unknown as Series;

/** Bộ truyện lịch sử giả. */
const HISTORY_SERIES = { ...XIANXIA_SERIES, genre: "Lịch sử", targetWords: HISTORY_TARGET } as unknown as Series;

/** Hai chương trước có tóm tắt. */
const PREVIOUS_CHAPTERS = [
  { number: 1, title: "Chương một", summary: "Tóm tắt một" },
  { number: 2, title: "Chương hai", summary: "Tóm tắt hai" },
];

/** Cặp system + prompt nền cho các lượt viết tiếp và viết lại mở đầu. */
const BASE_PAIR = { system: "SYS", prompt: "PROMPT" };

/** Cặp system + prompt do builder trả. */
type PromptPairLike = {
  /** Lời hệ thống. */
  system: string;
  /** Lời yêu cầu. */
  prompt: string;
};

/** Kênh lịch sử. */
const CHANNEL_HISTORY = "lich-su" as const;
/** Kênh chuyện đời. */
const CHANNEL_LIFE = "chuyen-doi" as const;

/** Chương hiện tại giả. */
function fakeChapter(number: number): Chapter {
  return { number, title: "Tên chương", outline: "- ý một\n- ý hai", dossier: null } as unknown as Chapter;
}

/** Ghép system + prompt của một cặp. */
function pairText(pair: PromptPairLike): string {
  return joinGolden({ system: pair.system, prompt: pair.prompt });
}

/** Bộ luật chấm mở đầu tiên hiệp. */
function xianxiaCheck(): OpeningCheck {
  return legacyValue<OpeningCheck>(editorModule, XIANXIA_CHECK_NAMES.constName, XIANXIA_CHECK_NAMES.functionName);
}

/** Hằng/luật tiên hiệp (hằng ở bản cũ, hàm ở bản mới). */
function xianxiaConstants(): string {
  const values = {
    openingRules: legacyValue(promptsModule, "OPENING_RULES", "openingRules"),
    firstPerson: legacyValue(promptsModule, "FIRST_PERSON_STYLE", "firstPersonStyle"),
    firstHour: legacyValue(promptsModule, "FIRST_HOUR_RULES", "firstHourRules"),
    hit: legacyValue(promptsModule, "HIT_FORMULA", "hitFormula"),
    system: legacyValue(systemModule, "SYSTEM_SECTION", "systemSection"),
    systemStyle: legacyValue(systemModule, "SYSTEM_STYLE", "systemStyle"),
    // clean-scan-allow: tên export hằng (bản cũ) và hàm (bản mới) để so golden giữa hai phiên bản
    tropes: legacyValue(tropesModule, "TROPES", "tropes"),
    check: xianxiaCheck(),
  };

  return JSON.stringify(values);
}

/** Hằng/luật lịch sử (hằng ở bản cũ, hàm ở bản mới). */
function historyConstants(): string {
  const values = {
    style: legacyValue(historyModule, "HISTORY_STYLE", "historyStyle"),
    premise: legacyValue(historyModule, "HISTORY_PREMISE", "historyPremise"),
    bible: legacyValue(historyModule, "HISTORY_BIBLE", "historyBible"),
    openingRules: legacyValue(historyModule, "HISTORY_OPENING_RULES", "historyOpeningRules"),
    openingCheck: legacyValue(historyModule, "HISTORY_OPENING_CHECK", "historyOpeningCheck"),
    acts: legacyValue(historyModule, "HISTORY_ACTS", "historyActs"),
  };

  return JSON.stringify(values);
}

/** Luật meta (tiêu đề, thumbnail, mở đầu tập). */
function metaRules(): string {
  const values = {
    // clean-scan-allow: tên export hằng (bản cũ) và hàm (bản mới) để so golden giữa hai phiên bản
    noName: legacyValue(metaRulesModule, "NO_NAME_RULE", "noNameRule"),
    // clean-scan-allow: tên export hằng (bản cũ) và hàm (bản mới) để so golden giữa hai phiên bản
    hookTitle: legacyValue(metaRulesModule, "HOOK_TITLE_RULE", "hookTitleRule"),
    // clean-scan-allow: tên export hằng (bản cũ) và hàm (bản mới) để so golden giữa hai phiên bản
    coldOpen: legacyValue(metaRulesModule, "COLD_OPEN_RULE", "coldOpenRule"),
    // clean-scan-allow: tên export hằng (bản cũ) và hàm (bản mới) để so golden giữa hai phiên bản
    thumbText: legacyValue(metaRulesModule, "THUMB_TEXT_RULE", "thumbTextRule"),
  };

  return JSON.stringify(values);
}

/** Prompt đạo diễn có và không có đề tài. */
function storyboardTexts(): string {
  const withTopic = storyboardPrompt("Câu một. Câu hai.", DOSSIER_TEXT, "đề tài thử");
  const withoutTopic = storyboardPrompt(ONE_SENTENCE, DOSSIER_TEXT);

  return joinGolden({ topic: pairText(withTopic), bare: pairText(withoutTopic) });
}

/** Prompt viết tiếp tiên hiệp: còn nhiều, lượt cuối, chương ngắn. */
function continueTexts(): string {
  const more = continuePrompt(BASE_PAIR, WRITTEN_TEXT, LONG_TARGET_WORDS);
  const last = continuePrompt(BASE_PAIR, WRITTEN_TEXT, CONTINUE_MID_TARGET);
  const short = continuePrompt(BASE_PAIR, WRITTEN_TEXT, SHORT_TARGET_WORDS);

  return joinGolden({ more: pairText(more), last: pairText(last), short: pairText(short) });
}

/** Prompt chấm mở đầu: không tiêu đề, có tiêu đề, system. */
function reviewTexts(): string {
  const plain = reviewPrompt(OPENING_TEXT);
  const titled = reviewPrompt(OPENING_TEXT, { ...xianxiaCheck(), title: "Tiêu đề thử" });

  return joinGolden({ plain: plain.prompt, titled: titled.prompt, system: plain.system });
}

/** Prompt viết lại mở đầu: luật mặc định và luật tuỳ biến có văn phong. */
function rewriteTexts(): string {
  const plain = rewriteOpeningPrompt(BASE_PAIR, OPENING_TEXT, [0, 2]);
  const customCheck = { rules: ["luật a", "luật b"], editor: "vai", revisionStyle: "chuẩn thử" };
  const styled = rewriteOpeningPrompt(BASE_PAIR, OPENING_TEXT, { rules: [1], lint: ["lỗi máy"] }, customCheck);

  return joinGolden({ plain: pairText(plain), styled: pairText(styled) });
}

/** Prompt Script Editor cho lịch sử và chuyện đời. */
function reviseTexts(): string {
  const history = reviseScriptPrompt(CHANNEL_HISTORY, [{ para: 1, text: "Đoạn một", issues: [{ para: 1, kind: "hook", note: NOTE_TEXT }] }]);
  const life = reviseScriptPrompt(CHANNEL_LIFE, [{ para: 0, text: "Đoạn không", issues: [{ para: 0, kind: "logic", note: NOTE_TEXT }] }]);

  return joinGolden({ history: pairText(history), life: pairText(life) });
}

/** Prompt viết tiếp lịch sử: lượt giữa, lượt cuối, và bản bọc. */
function historyContinueTexts(): string {
  const wrapped = historyContinuePrompt(BASE_PAIR, WRITTEN_TEXT, HISTORY_TARGET);

  return joinGolden({ part: historyContinueTask(HISTORY_WRITTEN_MIDDLE), final: historyContinueTask(HISTORY_WRITTEN_LATE), wrapped: pairText(wrapped) });
}

/** Kết quả lọc đề tài nhạy cảm cho vài đề tài mẫu. */
function sensitiveResults(): string {
  const samples = ["Hoàng Sa", "năm 1960", "Trận thử 1288", "israel"];

  const results = samples.map(sample => isSensitiveTopic(sample));

  return JSON.stringify(results);
}

/** Câu nêu tên nguồn tra cứu bị bắt trong kịch bản mẫu. */
function referenceMentions(): string {
  const script = "Theo Wikipedia, quân hai bên giao chiến. Đêm ấy trời lạnh. Hồ sơ cho biết ông thua. Báo Tuổi Trẻ đăng tin.";

  const issues = referenceMentionIssues(script);

  return JSON.stringify(issues);
}

/** Tên export của schema SEO lịch sử (hằng ở bản cũ, hàm ở bản mới). */
const META_SCHEMA_NAME = "historyMetaSchema";

/** Mô tả bốn trường của schema SEO lịch sử (hằng zod ở bản cũ, hàm dựng schema ở bản mới). */
function metaFieldDescriptions(metaModule: Record<string, unknown>): Array<string | undefined> {
  const schema = legacyValue<{ shape: Record<string, { description?: string }> }>(metaModule, META_SCHEMA_NAME, META_SCHEMA_NAME);

  return Object.values(schema.shape).map(field => field.description);
}

/** Văn bản prompt nằm ở pipeline/history-*.ts: system SEO, mô tả schema SEO, ảnh dự phòng, ngữ cảnh QC. */
async function historyPipelineTexts(): Promise<string> {
  const metaModule = await import("../../pipeline/history-meta");
  const revisionModule = await import("../../pipeline/history-revision");
  const values = {
    metaSystem: legacySourceValue({ moduleExports: metaModule, functionName: "historyMetaSystem", file: "pipeline/history-meta.ts", marker: "const HISTORY_META_SYSTEM =" }),
    fallback: legacySourceValue({ moduleExports: metaModule, functionName: "thumbnailFallbackPrompt", file: "pipeline/history-script.ts", marker: "const thumbnailFallbackPrompt =", args: ["Tên chương"] }),
    qcContext: legacySourceValue({ moduleExports: revisionModule, functionName: "historyQcContext", file: "pipeline/history-revision.ts", marker: "const HISTORY_QC_CONTEXT =" }),
    metaFields: metaFieldDescriptions(metaModule),
  };

  return JSON.stringify(values);
}

/** Mẫu golden của nhóm story (tiên hiệp, lịch sử, meta-rules). */
export const STORY_GOLDEN_CASES: GoldenCase[] = [
  { name: "story.xianxia_consts", run: xianxiaConstants },
  { name: "story.xianxia_bible", run: () => pairText(biblePrompt("ý tưởng thử", "tiên hiệp")) },
  { name: "story.xianxia_outline_first_hour", run: () => pairText(outlinePrompt(XIANXIA_SERIES, [], FIRST_HOUR_COUNT, "xu hướng thử")) },
  { name: "story.xianxia_outline_later", run: () => pairText(outlinePrompt(XIANXIA_SERIES, PREVIOUS_CHAPTERS as unknown as Chapter[], LATER_OUTLINE_COUNT, null)) },
  { name: "story.xianxia_chapter_short_first_hour", run: () => pairText(chapterPrompt(XIANXIA_SERIES, PREVIOUS_CHAPTERS, fakeChapter(CHAPTER_FIRST_HOUR))) },
  { name: "story.xianxia_chapter_long_partial", run: () => pairText(chapterPrompt(LONG_SERIES, PREVIOUS_CHAPTERS, fakeChapter(CHAPTER_LATER), { partial: true })) },
  { name: "story.xianxia_chapter_long_full", run: () => pairText(chapterPrompt(LONG_SERIES, [], fakeChapter(CHAPTER_LATER_ALT))) },
  { name: "story.xianxia_continue", run: continueTexts },
  { name: "story.summary", run: () => pairText(summaryPrompt({ number: LATER_OUTLINE_COUNT, title: "Tên" }, "nội dung chương")) },
  { name: "story.editor_review", run: reviewTexts },
  { name: "story.editor_rewrite", run: rewriteTexts },
  { name: "story.editor_critic", run: () => pairText(critiqueScriptPrompt({ channel: CHANNEL_HISTORY, rules: ["luật a", "luật b"] }, ["Đoạn không", "Đoạn một"])) },
  { name: "story.editor_revise", run: reviseTexts },
  { name: "story.history_consts", run: historyConstants },
  { name: "story.history_writer", run: () => historyWriterSystem() },
  { name: "story.history_chapter", run: () => pairText(historyChapterPrompt(HISTORY_SERIES, fakeChapter(1), DOSSIER_TEXT)) },
  { name: "story.history_continue", run: historyContinueTexts },
  { name: "story.history_outline", run: () => pairText(historyOutlinePrompt(HISTORY_SERIES, [{ number: 1, title: "Đề tài cũ" }], LATER_OUTLINE_COUNT)) },
  { name: "story.history_sensitive", run: sensitiveResults },
  { name: "story.history_fact_check", run: () => pairText(factCheckPrompt("kịch bản thử", DOSSIER_TEXT)) },
  { name: "story.history_reference_mentions", run: referenceMentions },
  { name: "story.history_storyboard", run: storyboardTexts },
  { name: "story.history_pipeline_texts", run: historyPipelineTexts },
  { name: "story.meta_rules", run: metaRules },
];
