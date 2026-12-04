import { and, asc, desc, eq, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, type Chapter, type Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import type { TextProvider } from "@/lib/ai/types";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { CrewRecorder, type CrewJobCtx } from "../../../pipeline/crew";
import type { ChannelId } from "@/lib/crew/channel-style";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { editScript, polishOpening, shouldPolishOpening, XIANXIA_OPENING_CHECK, type OpeningCheck } from "./editor";
import { isLifeStory, LIFE_OPENING_CHECK, lifeIsFinalPart, lifeOutlinePrompt, lifeTargetWords } from "./life";
import { LIFE_AVOID_STORIES, lifeAvoidFromStories, lifeOpeningLint, type LifeAvoid } from "./life-anti-template";
import { HISTORY_OPENING_CHECK, historyIsFinalPart, historyScriptComplete, isHistoryStory, isSensitiveTopic, wikiTitleOf } from "./history";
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
  summaryPrompt,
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
    .select({ title: chapters.title, content: sql<string>`left(${chapters.content}, 30000)` })
    .from(chapters)
    .where(recent)
    .orderBy(desc(chapters.number))
    .limit(LIFE_AVOID_STORIES);
  rows.reverse();
  return lifeAvoidFromStories(rows);
}

/** Bộ luật chấm mở đầu theo thể loại của bộ truyện. */
export function openingCheckFor(s: Pick<Series, "genre">, history: boolean): OpeningCheck {
  if (history) return HISTORY_OPENING_CHECK;
  return isLifeStory(s) ? LIFE_OPENING_CHECK : XIANXIA_OPENING_CHECK;
}
export async function draftBible(idea: string, genre: string) {
  return textProvider().generateJson({ ...biblePrompt(idea, genre), schema: bibleSchema, temperature: 1, task: "story" });
}

/** Thêm `count` chương ở trạng thái `outline` nối tiếp chương cuối hiện có; trả số chương thực sự đã thêm (lịch sử có thể loại bớt). */
export async function planChapters(seriesId: number, count: number): Promise<number> {
  const s = await getSeries(seriesId);
  const previous = await listChapters(seriesId);
  const { chapters: drafts } = await textProvider().generateJson({
    ...(isLifeStory(s) ? lifeOutlinePrompt(s, previous, count, await loadLifeAvoid(seriesId)) : outlinePrompt(s, previous, count, trendsBrief(freshInsights(await loadTrends())))),
    schema: outlineSchema,
    temperature: 0.9,
    task: "story",
  });

  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  // Lịch sử: loại đề tài nhạy cảm chính trị hoặc thiếu dòng "Wikipedia:" trước khi lưu (chủ kênh: "cái gì nhạy cảm quá thì né").
  const kept = isHistoryStory(s) ? drafts.filter((d) => !isSensitiveTopic(`${d.title}\n${d.outline}`) && wikiTitleOf(d.outline) != null) : drafts;
  if (kept.length < drafts.length) console.log(`  loại ${drafts.length - kept.length} đề tài nhạy cảm/thiếu Wikipedia`);
  if (!kept.length) return 0;
  await db()
    .insert(chapters)
    .values(
      kept.map((d, i) => ({
        seriesId,
        number: startAt + i,
        // Model hay tự thêm "Chương N:" vào tiêu đề — UI đã hiển thị số chương.
        title: d.title.replace(/^\s*chương\s*\d+\s*[:.\-–—]\s*/i, ""),
        outline: d.outline,
      })),
    );
  return kept.length;
}

export type WriteMode = "start" | "continue" | "finish";

/**
 * Viết lại RIÊNG đoạn mở đầu của một truyện chuyện đời đã viết xong (luật mở đầu mới), giữ nguyên thân truyện, trạng thái, tóm tắt.
 * Dùng cho truyện viết trước khi có luật 40 giây đầu (#10090: mất 42% người xem trong 40s). CLI: render.ts "repolish:<videoIds>".
 */
export async function repolishLifeOpening(chapterId: number): Promise<{ changed: boolean; warning: string | null }> {
  const chapter = await getChapter(chapterId);
  const s = await getSeries(chapter.seriesId);
  if (!isLifeStory(s)) throw new Error(`Chương #${chapterId} không phải chuyện đời.`);
  if (!chapter.content.trim()) return { changed: false, warning: "Chưa có nội dung" };
  const life = { ...s, targetWords: lifeTargetWords(chapter.number) };
  const lifeAvoid = await loadLifeAvoid(s.id, chapter.number);
  const base = chapterPrompt(life, await previousChapters(chapter), chapter, { partial: isLongChapter(life.targetWords), lifeAvoid });
  const check = { ...openingCheckFor(life, false), title: chapter.title, lint: lifeOpeningLint(lifeAvoid) };
  const polished = await polishOpening(chapter.content, base, textProvider(), check);
  if (polished.content === chapter.content) return { changed: false, warning: polished.warning };
  await db().update(chapters).set({ content: polished.content, updatedAt: new Date() }).where(eq(chapters.id, chapterId));
  return { changed: true, warning: polished.warning };
}

/**
 * Viết chương theo từng lượt để mỗi request nằm dưới maxDuration (300s) của Vercel.
 * Trình duyệt điều phối: start → continue (tới khi `enough`, tối đa `maxContinues`: 2 lần, chương dài 5 lần) → finish (tóm tắt, chuyển chờ duyệt).
 */
export async function writeChapterStep(chapterId: number, mode: WriteMode, recorder: CrewRecorder = new CrewRecorder()) {
  let chapter = await getChapter(chapterId);
  if (chapter.status === "approved") throw new Error("Chương đã duyệt — bỏ duyệt trước khi viết lại.");
  const series0 = await getSeries(chapter.seriesId);
  // Chuyện đời: độ dài theo thử nghiệm A/B 60'/90' theo số truyện (lifeTargetWords), không theo cấu hình chung của bộ.
  const s = isLifeStory(series0) ? { ...series0, targetWords: lifeTargetWords(chapter.number) } : series0;
  const history = isHistoryStory(s);
  if (history && !chapter.dossier) chapter = { ...chapter, dossier: await ensureDossier(chapter) };
  // Lượt chốt trước lỗi (soát hỏng giữa chừng) mà kịch bản đã viết tới kết: chỉ chốt lại, không viết tiếp đè sau đoạn kết.
  if (history && mode === "continue" && historyScriptComplete(wordCount(chapter.content), s.targetWords))
    return { words: wordCount(chapter.content), enough: true, warning: null };
  const ai = textProvider();
  const ctx: CrewJobCtx = { chapterId, seriesId: chapter.seriesId };
  let content = chapter.content;
  let warning: string | null = null;

  if (mode === "finish" && history) {
    content = await factCheckChapter(chapter, s.title, content);
  }
  if (mode === "finish") {
    // Critic + Script Editor cho CẢ kịch bản (spec §5.2) chạy Ở ĐÚNG LÚC kịch bản đã CHỐT: lượt kết (chương
    // nhiều lượt viết tiếp cũng chỉ chấm ở đây, không chấm bản nháp giữa đường) — tiên hiệp (không `history`,
    // không `isLifeStory`) chưa có 2 vai này trong sổ nhân sự nên bỏ qua. Lịch sử: đoạn Script Editor sửa vẫn
    // được soát sự thật lại (trong `editScript`) trước khi lưu — không lọt chi tiết bịa qua vòng Critic. Bỏ
    // qua trên Vercel như lượt chấm mở đầu (`shouldPolishOpening`) — cùng giới hạn 300 giây/lượt.
    if ((history || isLifeStory(s)) && shouldPolishOpening()) {
      const revised = await runScriptCriticRound({
        ai,
        recorder,
        ctx,
        channel: history ? "lich-su" : "chuyen-doi",
        rules: openingCheckFor(s, history).rules,
        content,
        dossierText: history ? dossierText(chapter.dossier!) : undefined,
      });
      if (revised.warning) warning = revised.warning;
      content = revised.text;
    }
    const summary = await ai.generateText({ ...summaryPrompt(chapter, content), temperature: 0.3, tier: "cheap", task: "summary" });
    await db().update(chapters).set({ content, summary, status: "draft", updatedAt: new Date() }).where(eq(chapters.id, chapterId));
  } else {
    const lifeAvoid = isLifeStory(s) ? await loadLifeAvoid(s.id, chapter.number) : undefined;
    const base = chapterPrompt(s, await previousChapters(chapter), chapter, { partial: isLongChapter(s.targetWords), lifeAvoid });
    const request = partPrompt({ mode, base, content, s });
    const lessons = await lessonsFor({ role: "writer", channel: s.channel });
    const part = await ai.generateText({
      ...request,
      routes: crewRoutes("writer", await loadCrewOverrides()),
      system: withCrewLessons({ text: request.system, lessons }),
      maxOutputTokens: 16000,
      temperature: 0.9,
      task: "story",
    });
    content = mode === "start" ? part : `${content}\n\n${dropRepeatedParagraphs(content, part)}`;
    const save = (text: string) => db().update(chapters).set({ content: text, summary: "", status: "outline", updatedAt: new Date() }).where(eq(chapters.id, chapterId));
    // Lưu ngay bản vừa viết: bước chấm phía sau lỗi/bị cắt cũng không mất lượt viết 16k token.
    await save(content);
    // Biên tập viên AI chấm 300 từ đầu ngay lượt đầu — viết lại lúc này rẻ nhất, trước khi tốn các lượt viết tiếp và giọng đọc.
    // Mỗi thể loại một bộ luật (28/11/2026: chuyện đời mở bằng tuổi mất ~60% người xem). Lịch sử: viết lại dùng prompt có hồ sơ,
    // soát sự thật lượt cuối vẫn chạy sau → không lọt chi tiết bịa.
    if (mode === "start" && shouldPolishOpening()) {
      // Chuyện đời: thêm kiểm tra máy — cụm cấm + trùng câu mở đầu các truyện gần đây (life-anti-template.ts).
      const openingRules = openingCheckFor(s, history);
      // Chuyện đời: kèm tiêu đề để biên tập viên chấm "40 giây đầu diễn đúng cảnh tiêu đề hứa".
      const checkBase = isLifeStory(s) ? { ...openingRules, title: chapter.title } : openingRules;
      // Ghi vai script-editor vào crew_jobs (spec §6) — hàm này chạy cả trên Vercel (server action) nên lỗi ghi
      // DB chỉ cảnh báo (CrewRecorder đã tự nuốt), không được làm hỏng lượt viết.
      const scriptEditorJob = await recorder.start("script-editor", ctx);
      let polished: Awaited<ReturnType<typeof polishOpening>>;
      try {
        polished = await polishOpening(content, base, ai, lifeAvoid ? { ...checkBase, lint: lifeOpeningLint(lifeAvoid) } : checkBase);
      } catch (e) {
        await scriptEditorJob.fail(e);
        throw e;
      }
      warning = polished.warning;
      if (polished.warning) await scriptEditorJob.returned(polished.warning);
      else await scriptEditorJob.done({ summary: polished.content === content ? "Mở đầu đạt ngay, không cần viết lại" : "Mở đầu: đạt sau viết lại" });
      if (polished.content !== content) await save((content = polished.content));
    }
  }
  const words = wordCount(content);
  if (history) {
    // Như chuyện đời: xong khi vừa viết lượt KẾT (lượt cuối chốt theo số từ còn thiếu trước lượt đó).
    return { words, enough: mode === "continue" && historyIsFinalPart(wordCount(chapter.content), s.targetWords), warning };
  }
  if (isLifeStory(s)) {
    // Chuyện đời ~1 tiếng: xong khi vừa viết lượt KẾT (dù dài/ngắn — viết thêm là dán đoạn sau đoạn kết). Lượt giữa viết dư
    // chữ vẫn chưa xong vì truyện chưa kết; lượt sau sẽ là lượt KẾT.
    const ended = mode === "continue" && lifeIsFinalPart(wordCount(chapter.content), s.targetWords);
    return { words, enough: ended, warning };
  }
  return { words, enough: words >= s.targetWords * 0.8, warning };
}

/** Đầu vào vòng Critic → Script Editor cho CẢ kịch bản, chạy ở lượt chốt trong `writeChapterStep`. */
type ScriptCriticRoundInput = {
  ai: TextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  channel: ChannelId;
  rules: readonly string[];
  content: string;
  /** Chỉ lịch sử: hồ sơ tư liệu để soát lại sự thật đoạn Script Editor vừa sửa. */
  dossierText?: string;
};

/**
 * Chạy `editScript` (Critic chấm cả kịch bản → Script Editor sửa đúng đoạn bị chê) và ghi 2 dòng `crew_jobs`
 * (`critic`: điểm + model; `script-editor`: tóm tắt sửa/giữ nguyên). `editScript` không bao giờ ném (hết
 * quota/lỗi AI → giữ bản gốc kèm cảnh báo) nên không cần try/catch quanh lượt gọi này.
 */
async function runScriptCriticRound(o: ScriptCriticRoundInput): Promise<{ text: string; warning: string | null }> {
  const overrides = await loadCrewOverrides().catch((e) => {
    console.warn("⚠ Không đọc được crew_overrides, dùng mặc định sổ nhân sự:", e instanceof Error ? e.message : e);
    return {};
  });
  const criticJob = await o.recorder.start("critic", o.ctx);
  const scriptEditorJob = await o.recorder.start("script-editor", o.ctx);
  const edited = await editScript(o.ai, {
    text: o.content,
    channel: o.channel,
    rules: o.rules,
    critic: crewRoutes("critic", overrides),
    scriptEditor: crewRoutes("script-editor", overrides),
    dossierText: o.dossierText,
  });
  if (edited.critique) await criticJob.done({ summary: `Điểm ${edited.critique.score}, ${edited.critique.issues.length} góp ý`, score: edited.critique.score, model: edited.criticModel, output: edited.critique });
  else await criticJob.fail(new Error(edited.warning ?? "Critic lỗi, không chấm được"));
  if (edited.warning) await scriptEditorJob.returned(edited.warning);
  else await scriptEditorJob.done({ summary: edited.text === o.content ? "Không góp ý, giữ nguyên kịch bản" : "Đã sửa đoạn theo góp ý Critic", model: edited.scriptEditorModel });
  return { text: edited.text, warning: edited.warning };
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
  await db().update(chapters).set({ dossier, updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
  return dossier;
}

/**
 * Soát sự thật kịch bản lịch sử trước khi chốt. Đạt → trả kịch bản đã vá. Còn lỗi → lưu bản vá + lỗi ("chờ sửa"),
 * báo Telegram, ném FactCheckFailedError (lượt viết tự động sẽ nhảy sang đề tài kế).
 */
async function factCheckChapter(chapter: Chapter, seriesTitle: string, content: string): Promise<string> {
  const checked = await factCheckScript(textProvider(), content, dossierText(chapter.dossier!));
  await db()
    .update(chapters)
    .set({ content: checked.script, factIssues: checked.issues.length ? checked.issues : null, updatedAt: new Date() })
    .where(eq(chapters.id, chapter.id));
  if (!checked.issues.length) return checked.script;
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
export function listChapterRows(seriesId: number) {
  return db()
    .select({ id: chapters.id, number: chapters.number, title: chapters.title, status: chapters.status })
    .from(chapters)
    .where(eq(chapters.seriesId, seriesId))
    .orderBy(asc(chapters.number));
}

export function listChapters(seriesId: number) {
  return db().select().from(chapters).where(eq(chapters.seriesId, seriesId)).orderBy(asc(chapters.number));
}
