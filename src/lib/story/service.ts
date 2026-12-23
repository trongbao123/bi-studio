import { ownerChapterDraft, ownerRewriteInstruction, ownerLearningForSeries } from "./owner-feedback";
import { CHAPTER_FINISH_WRITE_MODE } from "./constants/chapter-writing.constant";
import { and, asc, desc, eq, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, type Chapter, type OpeningGateState, type Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { CrewRecorder, type CrewJobCtx } from "../../../pipeline/crew";
import {
  combineOpeningGate,
  OPENING_WORDS,
  openingGateVerdict,
  polishOpening,
  shouldPolishOpening,
  splitOpening,
  xianxiaOpeningCheck,
  type OpeningCheck,
  type Prompt,
} from "./editor";
import { applyTeaserGate, onLifeBody, type GateOutcome } from "./life-teaser-gate";
import { isLifeStory, lifeOpeningCheck, lifeIsFinalPart, lifeOutlinePrompt } from "./life";
import { sizedLifeStory } from "./life-target";
import { ensureLifeStoryBible } from "./life-architect";
import { selectPlannedDrafts } from "./story-plan";
import { lifeElderProfileSchema, plannedLifeElderProfile } from "./life-elder";
import { assertLifeElderSourceWritable, saveWritableChapter } from "./life-elder-hold";
import { currentLifeBible, lifeBibleNeeded } from "./life-bible";
import { previewOf, reportWriteProgress, settleWriteProgress, startWriterProgress } from "./write-progress";
import { WriteProgressStatus } from "./enums/WriteProgressStatus.enum";
import { WRITE_PROGRESS_BELOW_THRESHOLD_NOTE, WRITE_PROGRESS_REASON_CHARS } from "./constants/write-progress.constant";
import { saveFinishedChapter } from "./chapter-finish";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";
import { historyCriticSettings, lifeDoctorSettings, runScriptCriticRounds } from "./script-critic";
import { loadLifeAudience } from "./life-audience-data";
import { finishedOpeningStyle, lifeLintContext } from "./life-opening-context";
import { LIFE_AVOID_STORIES, LIFE_CLOSING_TAIL_CHARS, LIFE_CLOSING_WINDOW, lifeAvoidFromStories, lifeOpeningLint, type LifeAvoid } from "./life-anti-template";
import { assertCommonWriting } from "@/lib/football/football-story";
import { historyIsFinalPart, historyOpeningCheck, historyScriptComplete, isHistoryStory, wikiTitleOf } from "./history";
import { buildDossier, dossierText } from "./dossier";
import { factCheckScript, FactCheckFailedError } from "./fact-check";
import type { Dossier } from "./history-types";
import { escapeHtml, notify } from "@/lib/notify";
import { freshInsights, loadTrends, trendsBrief } from "@/lib/trends";
import {
  bibleSchema,
  biblePrompt,
  chapterPrompt,
  outlinePrompt,
  outlineSchema,
  type RecalledChapter,
  continuePrompt,
  historyContinuePrompt,
  dropRepeatedParagraphs,
  isLongChapter,
  maxContinues,
  wordCount,
} from "./prompts";


/**
 * Chuyện đời: đồ vật trung tâm + câu mở đầu của ~10 truyện đã viết gần nhất (trước truyện số `beforeNumber` nếu có) để prompt/biên tập tránh lặp.
 * Prompt builder giữ thuần: đọc DB ở đây, truyền kết quả vào.
 */
export async function loadLifeAvoid(seriesId: number, beforeNumber?: number): Promise<LifeAvoid> {
  // Chỉ nạp ~10 truyện gần nhất và 30.000 ký tự đầu mỗi truyện (nội dung đầy đủ ~100KB/truyện không cần cho việc này).
  const recent = and(eq(chapters.seriesId, seriesId), ne(chapters.content, ""), ...(beforeNumber === undefined ? [] : [lt(chapters.number, beforeNumber)]));
  const rows = await db()
    .select({ title: chapters.title, content: sql<string>`left(${chapters.content}, 30000)`, tail: sql<string>`right(${chapters.content}, ${LIFE_CLOSING_TAIL_CHARS})`, storyBible: chapters.storyBible })
    .from(chapters)
    .where(recent)
    .orderBy(desc(chapters.number))
    .limit(LIFE_AVOID_STORIES);
  rows.reverse();
  return lifeAvoidFromStories(rows);
}

/** Đoạn kết các truyện chuyện đời gần đây (trước truyện số `beforeNumber`) để Doctor bắt kết lặp. */
async function loadLifeClosings(seriesId: number, beforeNumber: number): Promise<string[]> {
  const { stories } = await loadLifeAvoid(seriesId, beforeNumber);
  return stories.slice(-LIFE_CLOSING_WINDOW).flatMap((story) => (story.closing ? [story.closing] : []));
}

/** Bộ luật chấm mở đầu theo thể loại của bộ truyện. */
export function openingCheckFor(s: Pick<Series, "genre">, history: boolean, elderAudience = true): OpeningCheck {
  if (history) {
    return historyOpeningCheck();
  }

  return isLifeStory(s) ? lifeOpeningCheck(elderAudience) : xianxiaOpeningCheck();
}
export async function draftBible(idea: string, genre: string) {
  return textProvider().generateJson({ ...biblePrompt(idea, genre), schema: bibleSchema, temperature: 1, job: "story-bible" });
}

/** Thêm `count` chương ở trạng thái `outline` nối tiếp chương cuối hiện có; trả số chương thực sự đã thêm (lịch sử có thể loại bớt). */
export async function planChapters(seriesId: number, count: number): Promise<number> {
  const [s, previous] = await Promise.all([getSeries(seriesId).then(assertCommonWriting), listChapters(seriesId)]);
  const schema = isLifeStory(s) ? outlineSchema.extend({ chapters: outlineSchema.shape.chapters.element.extend({ elderProfile: lifeElderProfileSchema }).array().min(1) }) : outlineSchema;
  const elderAudience = isLifeStory(s);
  const avoid = elderAudience ? await loadLifeAvoid(seriesId) : undefined;
  const audience = elderAudience ? await loadLifeAudience(seriesId) : undefined;
  const cachedTrends = elderAudience ? undefined : await loadTrends(s.channel);
  const recentTrends = cachedTrends ? freshInsights(cachedTrends) : undefined;
  const trendNote = recentTrends ? trendsBrief(recentTrends) : "";
  const request = elderAudience ? lifeOutlinePrompt(s, previous, count, { avoid, audience }) : outlinePrompt(s, previous, count, trendNote);
  const { chapters: drafts } = await textProvider().generateJson({
    ...request,
    schema,
    temperature: 0.9,
    job: "outline",
  });

  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  const kept = selectPlannedDrafts({ series: s, drafts, previous });
  if (!kept.length) return 0;

  const chapterInsert = (draft: (typeof kept)[number], index: number) => {
    const number = startAt + index;
    const title = draft.title.replace(/^\s*chương\s*\d+\s*[:.\-–—]\s*/i, "");
    const elderProfile = elderAudience ? plannedLifeElderProfile({ ...draft, number }) : null;

    return { seriesId, number, title, outline: draft.outline, elderProfile };
  };
  const values = kept.map(chapterInsert);

  await db().insert(chapters).values(values);

  return kept.length;
}

export type WriteMode = "start" | "continue" | "finish";

/** Thể loại mặc định (không phải lịch sử/chuyện đời, không có mốc "lượt KẾT" riêng): coi là đủ chữ khi đạt tỉ lệ này của targetWords. */
const ENOUGH_WORDS_RATIO = 0.8;

/**
 * Bộ còn chương "draft" chưa qua được cổng mở đầu/kịch bản ("blocked" = trượt luật, "pending" = chưa chấm) thì
 * KHÔNG viết chương mới cho bộ đó — review round 1 blocker: trước đây `writeSeries`/`historyAutoStep` vẫn viết
 * tiếp mỗi lượt daily dù chương cũ còn bị chặn (không tạo `videos` nên kho không bao giờ tăng), đốt token/quota
 * vô hạn cho tới khi chủ kênh duyệt tay hoặc sửa. Dùng ở `pipeline/daily.ts` (writeSeries) và
 * `pipeline/history-script.ts` (historyAutoStep) — cả 2 đều chỉ cần truyền đúng các chương "draft" của 1 bộ.
 */
// Vị từ + Telegram "còn chương chưa qua cổng" (dùng ở cả pipeline/daily.ts và pipeline/history-script.ts) tách
// sang ./opening-gate.ts (tránh file này vượt ngưỡng dòng); re-export giữ nguyên đường import công khai cũ.
export { hasUnresolvedOpeningGate, markOpeningGateNotifiedStuck, notifyUnresolvedOpeningGateOnce, unnotifiedUnresolvedOpeningGate } from "./opening-gate";

/**
 * Viết lại RIÊNG đoạn mở đầu của một truyện chuyện đời đã viết xong (luật mở đầu mới), giữ nguyên thân truyện, trạng thái, tóm tắt.
 * Dùng cho truyện viết trước khi có luật 40 giây đầu (#10090: mất 42% người xem trong 40s). CLI: render.ts "repolish:<videoIds>".
 */
export async function repolishLifeOpening(chapterId: number): Promise<{ changed: boolean; warning: string | null }> {
  const chapter = await getWritableChapter(chapterId);
  const s = await getSeries(chapter.seriesId);
  if (!isLifeStory(s)) throw new Error(`Chương #${chapterId} không phải chuyện đời.`);
  if (!chapter.content.trim()) return { changed: false, warning: "Chưa có nội dung" };

  const life = await sizedLifeStory({ story: s, chapterId, startsNewStory: false });
  const lifeAvoid = await loadLifeAvoid(s.id, chapter.number);
  const base = chapterPrompt(life, await previousChapters(chapter), chapter, { partial: isLongChapter(life.targetWords), lifeAvoid });
  const openingPolicy = { ...openingCheckFor(life, false, Boolean(chapter.elderProfile)), title: chapter.title, lint: lifeOpeningLint(lifeAvoid, lifeLintContext(chapter)) };
  const polished = await onLifeBody({ life: true, content: chapter.content, work: async (body) => polishOpening(body, base, textProvider(), openingPolicy) });
  if (polished.content === chapter.content) return { changed: false, warning: polished.warning };

  await saveWritableChapter({ source: chapter, changes: { content: polished.content, updatedAt: new Date() } });
  return { changed: true, warning: polished.warning };
}

/** Đầu vào `gradeOpening` — `base`/`lifeAvoid` có sẵn (lượt "start" đã build cho prompt viết) thì dùng lại, không
 * thì tự build từ `chapter`/`s` (lượt chấm bù `regradeOpeningGate`, AC-3). */
type GradeOpeningInput = {
  chapter: Chapter;
  s: Series;
  content: string;
  ai: RoutedTextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  base?: Prompt;
  lifeAvoid?: LifeAvoid;
};

/**
 * Chấm mở đầu (`polishOpening`) và, nếu cần, viết lại — dùng chung cho lượt viết đầu (`writeChapterStep` mode
 * "start") và lượt chấm bù chương từng bị bỏ qua vì chạy trên Vercel (`regradeOpeningGate`, LIFE-OPENING-GATE
 * AC-3). Ghi 1 dòng `crew_jobs` vai script-editor; trả verdict cổng qua `openingGateVerdict` (AC-1/AC-2: lỗi
 * chấm hay trượt luật đều không còn im lặng cho qua).
 */
async function gradeOpening(o: GradeOpeningInput): Promise<{ content: string; gate: OpeningGateState | null }> {
  await reportWriteProgress(o.chapter.id, { step: WriteProgressStep.Opening });
  const history = isHistoryStory(o.s);
  const lifeAvoid = o.lifeAvoid ?? (isLifeStory(o.s) ? await loadLifeAvoid(o.s.id, o.chapter.number) : undefined);
  const base = o.base ?? chapterPrompt(o.s, await previousChapters(o.chapter), o.chapter, { partial: isLongChapter(o.s.targetWords), lifeAvoid });
  /** Editor chấm lời kể đầu thân độc lập với trailer do bước cuối viết theo tiêu đề đã khóa. */
  const openingRules = openingCheckFor(o.s, history, Boolean(o.chapter.elderProfile));
  const resolvedOpeningRules = lifeAvoid ? { ...openingRules, lint: lifeOpeningLint(lifeAvoid, lifeLintContext(o.chapter)) } : openingRules;
  // Hàm này chạy cả trên Vercel (server action) nên lỗi ghi DB chỉ cảnh báo (CrewRecorder đã tự nuốt), không được làm hỏng lượt viết.
  const scriptEditorJob = await o.recorder.start("script-editor", o.ctx);
  let polished: Awaited<ReturnType<typeof polishOpening>>;
  try {
    polished = await onLifeBody({ life: isLifeStory(o.s), content: o.content, work: async (body) => polishOpening(body, base, o.ai, resolvedOpeningRules) });
  } catch (e) {
    await scriptEditorJob.fail(e);
    throw e;
  }
  // Lịch sử (AC-5, review round 1 #2): mở đầu VIẾT LẠI đạt luật kể chuyện nhưng CHƯA qua soát sự thật —
  // `polishOpening` chỉ chấm theo OpeningCheck.rules (nhịp kể), không chấm sự thật.
  const verified = await verifyHistoryOpeningRewrite({ history, ai: o.ai, dossier: o.chapter.dossier, original: o.content, polished, words: resolvedOpeningRules.openingWords ?? OPENING_WORDS });
  if (verified.warning) await scriptEditorJob.returned(verified.warning);
  else await scriptEditorJob.done({ summary: verified.content === o.content ? "Mở đầu đạt ngay, không cần viết lại" : "Mở đầu: đạt sau viết lại" });
  return { content: verified.content, gate: openingGateVerdict({ warning: verified.warning, skipped: false }) };
}

/** Đầu vào `verifyHistoryOpeningRewrite`. */
type VerifyHistoryOpeningInput = {
  history: boolean;
  ai: RoutedTextProvider;
  dossier: Dossier | null;
  original: string;
  polished: { content: string; warning: string | null };
  words: number;
};

/**
 * Lịch sử (AC-5, review round 1 #2): `polishOpening` viết lại mở đầu và báo ĐẠT luật kể chuyện, nhưng câu mới
 * chưa qua soát sự thật — nếu mở đầu này được chấm bù ở lượt KẾT (SAU `factCheckChapter` đã chạy) hoặc ở
 * `regradeOpeningGate` (chương "draft" đã chốt, không còn lượt soát nào chạy sau), chi tiết bịa có thể lọt
 * thẳng vào dựng. Soát riêng đoạn mở đầu mới; còn chi tiết chưa đúng tư liệu → phục hồi mở đầu GỐC (trước viết
 * lại) và báo warning (AC-1 sẽ chặn), không bao giờ lưu câu chưa qua soát. Không phải lịch sử, mở đầu không
 * đổi, không đạt luật kể chuyện, hoặc chưa có hồ sơ thì giữ nguyên kết quả `polishOpening`.
 */
async function verifyHistoryOpeningRewrite(o: VerifyHistoryOpeningInput): Promise<{ content: string; warning: string | null }> {
  if (!o.history || o.polished.content === o.original) return o.polished;
  if (o.polished.warning != null) {
    // Review round 2 (minor): mở đầu viết lại vẫn TRƯỢT luật kể chuyện — bản "ít lỗi nhất" (best) của
    // `polishOpening` CHƯA qua soát sự thật (polishOpening chỉ chấm nhịp kể, không chấm sự thật). Phục hồi mở
    // đầu GỐC (đã qua `factCheckChapter` soát sự thật trước đó) thay vì giữ bản chưa soát — chủ kênh có thể
    // duyệt tay chương "blocked" này (AC-1), không được để lọt câu chưa soát sự thật khi họ làm vậy.
    return { content: o.original, warning: o.polished.warning };
  }
  if (!o.dossier) return o.polished;
  const { opening, rest } = splitOpening(o.polished.content, o.words);
  const checked = await factCheckScript(o.ai, opening, dossierText(o.dossier));
  if (checked.issues.length) return { content: o.original, warning: `Mở đầu viết lại có ${checked.issues.length} chi tiết chưa đúng tư liệu lịch sử — đã giữ mở đầu gốc, cần xem lại` };
  const fixedOpening = checked.script.trim();
  return { content: rest ? `${fixedOpening}\n\n${rest}` : fixedOpening, warning: null };
}

/** Đầu vào `applyCriticGate` — vòng Critic/Script Editor cho CẢ kịch bản, dùng chung giữa `finishChapterGate`
 * (lượt KẾT) và `regradeOpeningGate` (chấm bù chương "draft" cũ) để không lặp cùng khối gọi. */
type CriticGateInput = {
  s: Series;
  chapter: Chapter;
  history: boolean;
  content: string;
  openingGate: OpeningGateState | null;
  ai: RoutedTextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
};

/** Kết quả cổng kịch bản: `warning` khác null khi chương được cho qua dù điểm chưa tới ngưỡng đạt (Script Doctor 70–79). */
type CriticGateOutcome = GateOutcome;

/**
 * Chấm + sửa CẢ kịch bản (spec §5.2, AC-4): lịch sử dùng Critic, chuyện đời dùng Script Doctor đối chiếu hồ sơ truyện
 * — tiên hiệp (không `history`, không `isLifeStory`) chưa có vai này trong sổ nhân sự nên bỏ qua. Bỏ qua trên Vercel
 * như lượt chấm mở đầu (giới hạn 300s) → gộp "pending" (AC-3). Gộp verdict với `openingGate` đã có bằng `combineOpeningGate`.
 * Cho qua kèm cảnh báo thì báo Telegram một lần (chủ kênh theo dõi tỉ lệ chương điểm thấp).
 */
async function applyCriticGate(o: CriticGateInput): Promise<CriticGateOutcome> {
  if (!(o.history || isLifeStory(o.s))) return { content: o.content, openingGate: o.openingGate, warning: null };
  if (!shouldPolishOpening()) {
    // AC-3: chưa chấm, không phải trượt — `regradeOpeningGate` (daily, ngoài Vercel) chấm bù trước khi chương đủ điều kiện dựng.
    return { content: o.content, openingGate: combineOpeningGate(o.openingGate, { status: "pending", reason: null }), warning: null };
  }

  // Chấm CẢ kịch bản → chuyện đời dùng luật cả truyện (không chỉ luật 450 từ đầu), lịch sử dùng luật mở đầu + hồ sơ tư liệu.
  const settings = o.history ? historyCriticSettings({ rules: openingCheckFor(o.s, o.history, Boolean(o.chapter.elderProfile)).rules, dossierText: dossierText(o.chapter.dossier!) }) : lifeDoctorSettings(currentLifeBible(o.chapter), await loadLifeClosings(o.s.id, o.chapter.number), o.chapter.elderProfile ?? undefined, o.chapter.title);
  const channel = o.history ? "lich-su" : "chuyen-doi";

  if (!o.history) await reportWriteProgress(o.chapter.id, { step: WriteProgressStep.Doctor });
  const runRounds = async (text: string) => {
    const rounds = await runScriptCriticRounds({ ai: o.ai, recorder: o.recorder, ctx: o.ctx, channel, content: text, ...settings });

    return { ...rounds, content: rounds.text };
  };
  const revised = await onLifeBody({ life: isLifeStory(o.s), content: o.content, work: runRounds });
  const openingGate = combineOpeningGate(o.openingGate, revised.gate);
  // Cổng vẫn chặn (vd mở đầu trượt) thì không báo "đã cho qua" — tránh 2 tin Telegram mâu thuẫn.
  if (revised.warning && openingGate?.status !== "blocked") await notify(`⚠️ <b>${escapeHtml(o.s.title)}</b> — "${escapeHtml(o.chapter.title)}": ${escapeHtml(revised.warning)}`);

  return { content: revised.content, openingGate, warning: revised.warning };
}

/** Đầu vào `finishChapterGate` — áp cổng mở đầu/kịch bản ở lượt KẾT, tách khỏi `writeChapterStep` để hàm
 * điều phối không vượt ngưỡng dòng logic. */
type FinishGateInput = {
  chapter: Chapter;
  s: Series;
  history: boolean;
  content: string;
  openingGate: OpeningGateState | null;
  ai: RoutedTextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
};

/**
 * Áp cổng mở đầu/kịch bản ở lượt KẾT (LIFE-OPENING-GATE AC-1/AC-3/AC-4): chấm bù mở đầu còn "pending" (nếu hết
 * giới hạn Vercel), rồi vòng Critic/Script Editor cho CẢ kịch bản — gộp cả hai verdict bằng `combineOpeningGate`
 * (qua `applyCriticGate`).
 */
async function finishChapterGate(o: FinishGateInput): Promise<CriticGateOutcome> {
  let content = o.content;
  let openingGate = o.openingGate;
  // AC-3: lượt "start" trước đó bỏ qua chấm mở đầu vì chạy trên Vercel ("pending") — chấm bù NGAY ở lượt KẾT
  // này nếu đang chạy ngoài Vercel, TRƯỚC khi chương được lưu "draft" (điều kiện để được duyệt/dựng).
  if (openingGate?.status === "pending" && shouldPolishOpening()) {
    const graded = await gradeOpening({ chapter: o.chapter, s: o.s, content, ai: o.ai, recorder: o.recorder, ctx: o.ctx });
    content = graded.content;
    openingGate = graded.gate;
  }
  const critic = await applyCriticGate({ s: o.s, chapter: o.chapter, history: o.history, content, openingGate, ai: o.ai, recorder: o.recorder, ctx: o.ctx });

  return applyTeaserGate({ chapter: o.chapter, s: o.s, outcome: critic, ai: o.ai, recorder: o.recorder, ctx: o.ctx });
}

/**
 * Viết chương theo từng lượt để mỗi request nằm dưới maxDuration (300s) của Vercel.
 * Trình duyệt điều phối: start → continue (tới khi `enough`, tối đa `maxContinues`: 2 lần, chương dài 5 lần) → finish (tóm tắt, chuyển chờ duyệt).
 * Cổng mở đầu/kịch bản (LIFE-OPENING-GATE): `blocked` (trả kèm `words`/`enough`/`warning`) = chương trượt luật
 * sau hết lượt sửa hoặc biên tập viên AI lỗi — nơi gọi (`pipeline/daily.ts`) không được tự duyệt/dựng khi `blocked`.
 */
export async function writeChapterStep(chapterId: number, mode: WriteMode, recorder: CrewRecorder = new CrewRecorder()) {
  try {
    const outcome = await runChapterStep(chapterId, mode, recorder);
    if (mode === CHAPTER_FINISH_WRITE_MODE) {
      const heldReason = outcome.blocked && outcome.warning ? `${WRITE_PROGRESS_BELOW_THRESHOLD_NOTE}: ${outcome.warning}` : outcome.warning;
      await settleWriteProgress(chapterId, WriteProgressStatus.Done, heldReason);
    }

    return outcome;
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, WRITE_PROGRESS_REASON_CHARS);
    await settleWriteProgress(chapterId, WriteProgressStatus.Failed, reason);
    throw error;
  }
}

/** Thân `writeChapterStep` — tách ra để lượt viết luôn được đóng tiến độ (xong/lỗi) ở một chỗ. */
async function runChapterStep(chapterId: number, mode: WriteMode, recorder: CrewRecorder) {
  let chapter = await getWritableChapter(chapterId);
  if (chapter.status === "approved") throw new Error("Chương đã duyệt — bỏ duyệt trước khi viết lại.");

  const series0 = assertCommonWriting(await getSeries(chapter.seriesId));
  const s = await sizedLifeStory({ story: series0, chapterId, startsNewStory: mode === "start", rewriteTarget: ownerRewriteInstruction.getStore()?.targetWords }); // clean-scan-allow: WriteMode là union có sẵn, chưa có enum
  const history = isHistoryStory(s);
  if (history && !chapter.dossier) chapter = { ...chapter, dossier: await ensureDossier(chapter) };
  // Lượt chốt trước lỗi (soát hỏng giữa chừng) mà kịch bản đã viết tới kết: chỉ chốt lại, không viết tiếp đè sau đoạn kết.
  if (history && mode === "continue" && historyScriptComplete(wordCount(chapter.content), s.targetWords))
    return { words: wordCount(chapter.content), enough: true, warning: null, blocked: chapter.openingGate?.status === "blocked", openingGate: chapter.openingGate ?? null };
  const ai = textProvider();
  const ctx: CrewJobCtx = { chapterId, seriesId: chapter.seriesId };
  const requiresFactCheck = mode === CHAPTER_FINISH_WRITE_MODE && history;
  const writableSource = requiresFactCheck ? await factCheckChapter(chapter, s.title, chapter.content) : chapter;
  let content = writableSource.content;
  let warning: string | null = null;
  let openingGate: OpeningGateState | null = chapter.openingGate ?? null;

  if (mode === "finish") {
    const gated = await finishChapterGate({ chapter, s, history, content, openingGate, ai, recorder, ctx });
    content = gated.content;
    openingGate = gated.openingGate;
    warning = openingGate?.status === "blocked" ? openingGate.reason : gated.warning;
    const finished = { source: writableSource, chapter, story: s, content, openingGate, openingStyle: finishedOpeningStyle({ gated: gated.openingStyle, chapter, isLife: isLifeStory(s) }) };
    await saveFinishedChapter(finished);
  } else {
    const lifeAvoid = isLifeStory(s) ? await loadLifeAvoid(s.id, chapter.number) : undefined;
    // Chuyện đời: hồ sơ truyện được dựng và LƯU trước lượt Writer đầu; lỗi/Vercel thì không có hồ sơ, Writer viết kiểu cũ.
    const needsLifeBible = isLifeStory(s) && lifeBibleNeeded(mode, chapter);
    const writerChapter = needsLifeBible ? { ...chapter, storyBible: await ensureLifeStoryBible({ chapter, ai, recorder, ctx, avoid: lifeAvoid }) } : chapter;
    let writerSource = writerChapter;
    const base = chapterPrompt(s, await previousChapters(writerChapter), writerChapter, { partial: isLongChapter(s.targetWords), lifeAvoid });
    const request = partPrompt({ mode, base, content, s });
    const ownerNote = ownerRewriteInstruction.getStore()?.body;
    const ownerLearning = isLifeStory(s) && !ownerNote ? await ownerLearningForSeries(s.id) : "";
    const ownerSection = [ownerNote && `Chỉ dẫn ưu tiên cao nhất của chủ kênh\n${ownerNote}`, ownerLearning && `Chủ kênh đã góp ý gần đây\n${ownerLearning}`].filter(Boolean).join("\n\n");

    const lessons = await lessonsFor({ role: "writer", channel: s.channel });
    const writerSystem = `${withCrewLessons({ text: request.system, lessons })}${ownerSection ? `\n\n${ownerSection}` : ""}`;

    await startWriterProgress(chapterId, maxContinues(s.targetWords) + 1);
    const part = await ai.generateText({
      ...request,
      system: writerSystem,
      maxOutputTokens: 16000,
      temperature: 0.9,
      job: "writer",
    });
    content = mode === "start" ? part : `${content}\n\n${dropRepeatedParagraphs(content, part)}`;
    const openingStyle = { start: null, continue: chapter.openingStyle }[mode];
    const save = async (text: string, gate: OpeningGateState | null) => {
      const draft = { content: text, summary: "", status: "outline" as const, openingGate: gate, openingStyle, updatedAt: new Date() };
      writerSource = await saveWritableChapter({ source: writerSource, changes: draft });
      await reportWriteProgress(chapterId, { words: wordCount(text), preview: previewOf(text) });
    };
    // Lưu ngay bản vừa viết: bước chấm phía sau lỗi/bị cắt cũng không mất lượt viết 16k token. Lượt "start" ghi
    // "pending" NGAY (TRƯỚC khi chấm) — review round 1 #3: hết quota/crash giữa `gradeOpening` (ném ra ngay) mà
    // gate cũ còn là `null` (chương mới) thì lượt "continue" sau không bao giờ chấm lại mở đầu, lọt cổng. Ghi
    // "pending" trước đảm bảo trạng thái lưu luôn phản ánh đúng "chưa chấm xong" cho tới khi chấm thật xong.
    const startingGate = mode === "start" && shouldPolishOpening() ? ({ status: "pending", reason: null } as const) : openingGate;
    await save(content, startingGate);
    // Biên tập viên AI chấm 300 từ đầu ngay lượt đầu — viết lại lúc này rẻ nhất, trước khi tốn các lượt viết tiếp và giọng đọc.
    // Mỗi thể loại một bộ luật (28/11/2026: chuyện đời mở bằng tuổi mất ~60% người xem). Lịch sử: viết lại dùng prompt có hồ sơ,
    // soát sự thật lượt cuối vẫn chạy sau → không lọt chi tiết bịa.
    if (mode === "start") {
      if (shouldPolishOpening()) {
        const graded = await gradeOpening({ chapter, s, content, ai, recorder, ctx, base, lifeAvoid });
        content = graded.content;
        openingGate = graded.gate;
      } else {
        // AC-3: trên Vercel (giới hạn 300s/lượt) không chấm mở đầu ngay — đánh dấu "chưa chấm" (không phải trượt);
        // lượt daily (GitHub, ngoài Vercel) kế tiếp chấm bù (`regradeOpeningGate`) trước khi chương đủ điều kiện dựng.
        openingGate = { status: "pending", reason: null };
      }
      if (openingGate?.status === "blocked") warning = openingGate.reason;
      await save(content, openingGate);
    }
  }
  const words = wordCount(content);
  // `blocked` = trượt luật (dùng để hiện đúng chữ "trượt luật" trong thông báo); nhưng ĐIỀU KIỆN auto-approve/
  // dựng phải chặn ở `openingGate != null` (review round 2 #R2-1): "pending" (vd Critic hết quota giữa lượt
  // KẾT — review round 1 #4 đổi "blocked vĩnh viễn" sang "pending" — NẾU caller chỉ so `blocked` sẽ lách cổng
  // ngược lại) cũng chưa đủ điều kiện tự dựng, chỉ là CHƯA CHẤM chứ không phải trượt.
  const blocked = openingGate?.status === "blocked";
  if (history) {
    // Như chuyện đời: xong khi vừa viết lượt KẾT (lượt cuối chốt theo số từ còn thiếu trước lượt đó).
    return { words, enough: mode === "continue" && historyIsFinalPart(wordCount(chapter.content), s.targetWords), warning, blocked, openingGate };
  }
  if (isLifeStory(s)) {
    // Chuyện đời ~1 tiếng: xong khi vừa viết lượt KẾT (dù dài/ngắn — viết thêm là dán đoạn sau đoạn kết). Lượt giữa viết dư
    // chữ vẫn chưa xong vì truyện chưa kết; lượt sau sẽ là lượt KẾT.
    const ended = mode === "continue" && lifeIsFinalPart(wordCount(chapter.content), s.targetWords);
    return { words, enough: ended, warning, blocked, openingGate };
  }
  return { words, enough: words >= s.targetWords * ENOUGH_WORDS_RATIO, warning, blocked, openingGate };
}

/**
 * Chấm bù cổng mở đầu/kịch bản (LIFE-OPENING-GATE AC-3) cho chương đã viết XONG (status "draft") nhưng bị đánh
 * dấu "pending" vì lượt viết trước đó chạy trên Vercel (giới hạn 300s/lượt, `shouldPolishOpening` tắt). Gọi từ
 * daily (GitHub Actions, ngoài Vercel) TRƯỚC khi chương được coi là đủ điều kiện tự duyệt/dựng. Không phải
 * "pending", hoặc vẫn đang chạy trên Vercel, thì không làm gì (`ran: false`, giữ nguyên trạng thái đã lưu).
 */
export async function regradeOpeningGate(chapterId: number, recorder: CrewRecorder = new CrewRecorder()): Promise<{ ran: boolean; blocked: boolean }> {
  let chapter = await getWritableChapter(chapterId);
  if (chapter.openingGate?.status !== "pending" || !shouldPolishOpening()) {
    return { ran: false, blocked: chapter.openingGate?.status === "blocked" };
  }
  const series0 = await getSeries(chapter.seriesId);
  const s = await sizedLifeStory({ story: series0, chapterId, startsNewStory: false });
  const history = isHistoryStory(s);
  // Như `writeChapterStep` — đảm bảo có hồ sơ tư liệu trước khi `gradeOpening`/`applyCriticGate` cần soát sự
  // thật (review round 1: tránh `dossier!` ném khi null).
  if (history && !chapter.dossier) chapter = { ...chapter, dossier: await ensureDossier(chapter) };
  const ai = textProvider();
  const ctx: CrewJobCtx = { chapterId, seriesId: chapter.seriesId };
  const graded = await gradeOpening({ chapter, s, content: chapter.content, ai, recorder, ctx });
  const critic = await applyCriticGate({ s, chapter, history, content: graded.content, openingGate: graded.gate, ai, recorder, ctx });
  const applied = await applyTeaserGate({ chapter, s, outcome: critic, ai, recorder, ctx });
  await saveWritableChapter({ source: chapter, changes: { content: applied.content, openingGate: applied.openingGate, openingStyle: applied.openingStyle, updatedAt: new Date() } });
  return { ran: true, blocked: applied.openingGate?.status === "blocked" };
}

type PartRequest = { mode: WriteMode; base: { system: string; prompt: string }; content: string; s: Series };

/** Prompt của một lượt viết: lượt đầu dùng prompt gốc; lượt tiếp theo thể loại (lịch sử / chuyện đời / tiên hiệp). */
function partPrompt({ mode, base, content, s }: PartRequest) {
  if (mode === "start") return base;
  if (isHistoryStory(s)) return historyContinuePrompt(base, content, s.targetWords);
  return continuePrompt(base, content, s.targetWords, isLifeStory(s));
}

/** Hồ sơ tư liệu của đề tài lịch sử: gom từ Wikipedia theo dòng "Wikipedia:" trong dàn ý rồi lưu (chỉ gom một lần). */
async function ensureDossier(chapter: Chapter): Promise<Dossier> {
  const wiki = wikiTitleOf(chapter.outline);
  if (!wiki) throw new Error(`Đề tài "${chapter.title}" thiếu dòng "Wikipedia: <tiêu đề bài tiếng Anh>" trong dàn ý.`);
  const dossier = await buildDossier(wiki);
  await saveWritableChapter({ source: chapter, changes: { dossier, updatedAt: new Date() } });
  return dossier;
}

/**
 * Soát sự thật kịch bản lịch sử trước khi chốt. Đạt → trả kịch bản đã vá. Còn lỗi → lưu bản vá + lỗi ("chờ sửa"),
 * báo Telegram, ném FactCheckFailedError (lượt viết tự động sẽ nhảy sang đề tài kế).
 */
async function factCheckChapter(chapter: Chapter, seriesTitle: string, content: string): Promise<Chapter> {
  const checked = await factCheckScript(textProvider(), content, dossierText(chapter.dossier!));
  const changes = { content: checked.script, factIssues: checked.issues.length ? checked.issues : null, updatedAt: new Date() };
  const saved = await saveWritableChapter({ source: chapter, changes });
  if (!checked.issues.length) return saved;
  const sample = checked.issues.slice(0, 5).map((i) => `• “${escapeHtml(i.quote.slice(0, 80))}” → ${escapeHtml(i.note.slice(0, 120))}`).join("\n");
  await notify(`⚠️ <b>${escapeHtml(seriesTitle)}</b> — kịch bản "${escapeHtml(chapter.title)}" còn ${checked.issues.length} lỗi sự thật sau soát, CHƯA render (chờ sửa):\n${sample}`);
  throw new FactCheckFailedError(`Kịch bản "${chapter.title}" còn ${checked.issues.length} lỗi sự thật`, checked.issues);
}

/** Prompt đầy đủ để người dùng tự dán vào ChatGPT/Claude web nếu muốn. */
export async function manualPrompt(chapter: Chapter) {
  const [s, previous] = await Promise.all([getSeries(chapter.seriesId), previousChapters(chapter)]);
  return manualPromptOf(s, previous, chapter);
}

/** Ghép prompt thủ công từ dữ liệu đã nạp sẵn (trang chương nạp song song với các truy vấn khác). */
export function manualPromptOf(s: Series, previous: RecalledChapter[], chapter: Chapter) {
  const p = chapterPrompt(s, previous, chapter);
  return `${p.system}\n\n${p.prompt}`;
}

/** Chỉ số, tiêu đề, tóm tắt các chương trước — prompt chỉ cần bấy nhiêu (nội dung đầy đủ ~15KB/chương không dùng tới). */
export function previousChapters(chapter: Pick<Chapter, "seriesId" | "number">) {
  return db()
    .select({ number: chapters.number, title: chapters.title, summary: chapters.summary })
    .from(chapters)
    .where(and(eq(chapters.seriesId, chapter.seriesId), lt(chapters.number, chapter.number)))
    .orderBy(asc(chapters.number));
}

export async function getSeries(id: number) {
  const [row] = await db().select().from(series).where(eq(series.id, id));
  if (!row) throw new Error(`Không tìm thấy truyện #${id}.`);
  return row;
}

export async function getChapter(id: number): Promise<Chapter> {
  const [row] = await db().select().from(chapters).where(eq(chapters.id, id));
  if (!row) throw new Error(`Không tìm thấy chương #${id}.`);
  return row;
}

/** Danh sách chương gọn cho trang truyện (không kéo nội dung / dàn ý / tóm tắt của từng chương). */
export const listChapterRows = (seriesId: number) =>
  db()
    .select({ id: chapters.id, number: chapters.number, title: chapters.title, status: chapters.status })
    .from(chapters)
    .where(eq(chapters.seriesId, seriesId))
    .orderBy(asc(chapters.number));

/** Số từ của chương đếm ngay trong Postgres (tách theo khoảng trắng), 0 khi chưa viết — không kéo nội dung về Node. */
const chapterWordsSql = sql<number>`coalesce(array_length(regexp_split_to_array(nullif(btrim(${chapters.content}, E' \\t\\r\\n'), ''), '\\s+'), 1), 0)::int`;

/**
 * Cột chương bên trái trang chương: số, tiêu đề, trạng thái và số từ; không select nội dung.
 * @param seriesId - Mã truyện.
 * @returns Truy vấn các chương của truyện theo số chương.
 */
export const listChapterWordRows = (seriesId: number) =>
  db()
    .select({ id: chapters.id, number: chapters.number, title: chapters.title, status: chapters.status, words: chapterWordsSql })
    .from(chapters)
    .where(eq(chapters.seriesId, seriesId))
    .orderBy(asc(chapters.number));

export function listChapters(seriesId: number) {
  return db().select().from(chapters).where(eq(chapters.seriesId, seriesId)).orderBy(asc(chapters.number));
}


/** Read mutable story state only after the queue hold has been checked. */
async function getWritableChapter(chapterId: number): Promise<Chapter> {
  await assertLifeElderSourceWritable(chapterId);

  return ownerChapterDraft(chapterId) ?? getChapter(chapterId);
}
