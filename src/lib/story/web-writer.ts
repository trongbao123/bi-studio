import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type Chapter, type Series } from "@/db/schema";
import { saveOwnerChapterDraft } from "./chapter-edits";
import {
  LIFE_WRITER_SOURCE_WEB, WEB_ANSWER_NO_JSON_ERROR, WEB_ANSWER_SHORT_ERROR, WEB_PART_MIN_WORDS, WEB_WRITE_CHAPTER_STATUS,
  WEB_WRITE_DRAFT_PREFIX, WEB_WRITE_JSON_INSTRUCTION, WEB_WRITE_LEASE_MS, WEB_WRITE_OPENING_INSTRUCTION, WEB_WRITE_LEASE_PREFIX, WEB_WRITE_PART_JSON_INSTRUCTION,
  WEB_WRITER_AUTO_APPROVE_ON, WEB_WRITE_DRAFT_STATUS, WEB_WRITE_REWRITE_JSON_INSTRUCTION, WEB_WRITE_HELD_ERROR, WEB_WRITE_NOT_WAITING_ERROR, WEB_WRITE_OWNER_GUIDANCE_TITLE, WEB_WRITE_LESSON_ROLE,
} from "./constants/web-writer.constant";
import { MAX_PENDING_DRAFT_CHAPTERS } from "./constants/chapter-writing.constant";
import { ChapterStatus } from "./enums/ChapterStatus.enum";
import { PASTED_STORY_KEY } from "./constants/pasted-story.constant";
import { LIFE_GENRE, lifeContinueTask } from "./life";
import { LIFE_OPENING_MAX_REWRITES, LIFE_SCENE_OPENING_RULE, LIFE_TIME_JUMP_QUOTE_CHARS } from "./constants/life-opening.constant";
import { readLifeTarget, startLifeTarget } from "./life-target";
import { openingTimeJump } from "./life-time-jump";
import { escapeHtml, notify } from "@/lib/notify";
import { parsePastedStory, type PastedStory } from "./pasted-story";
import { chapterPrompt, dropRepeatedParagraphs, maxContinues, wordCount } from "./prompts";
import { loadLifeAvoid, previousChapters } from "./service";
import { queueVideo } from "./videos";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { hasLifeElderRewriteHold } from "./life-elder-hold";
import { ownerLearningForSeries } from "./owner-feedback";
import { WebWriteConflictError } from "./web-write-conflict-error";
import { WebWriteEventKind } from "./enums/WebWriteEventKind.enum";
import { planNextWebPart } from "./web-writer-parts";
import { recordWebWriteEvent } from "./web-writer-log";

/** Việc viết giao cho extension. */
export interface WebWriteJob {
  /** Chương cần viết. */
  chapterId: number;
  /** Tên chương hiện tại. */
  title: string;
  /** Prompt hồi đầu dán lên web AI, đã kèm luật trả JSON. */
  prompt: string;
}

/** Một hồi extension gửi về. */
export interface WebWritePart {
  /** Chương đã nhận việc. */
  chapterId: number;
  /** Số thứ tự lượt trả lời trong khung chat (1 = hồi đầu, bắt đầu lại bản nháp). */
  part: number;
  /** Nguyên văn câu trả lời của web AI. */
  answer: string;
  /** Web AI đã viết hồi này (gemini | chatgpt), để trang theo dõi hiển thị. */
  site?: string;
}

/** Studio trả lời extension sau mỗi hồi. */
export interface WebPartReply {
  /** true = truyện đã lưu và xếp dựng. */
  done: boolean;
  /** Prompt hồi kế tiếp gửi vào cùng khung chat (khi chưa xong). */
  prompt?: string;
  /** Video được xếp dựng (khi xong). */
  videoId?: number;
  /** Số từ đã gom. */
  words: number;
}

/** Bản nháp gom dần qua các hồi. */
interface WebWriteDraft {
  /** Tên truyện web AI đặt ở hồi đầu. */
  title?: string;
  /** Nội dung đã gom. */
  content: string;
  /** Số lượt web đã trả lời. */
  parts: number;
  /** Lượt vừa giao là hồi kết. */
  finalRequested: boolean;
  /** Số thứ tự hồi cuối đã nhận (để gửi trùng không cộng thêm). */
  lastPart?: number;
  /** Prompt hồi kế đã giao cho hồi cuối đã nhận. */
  nextPrompt?: string;
  openingRewrites?: number;
}

/**
 * Prompt hồi đầu cho web AI: prompt viết thường + luật trả một JSON.
 * @param basePrompt - prompt viết chương
 * @returns prompt đầy đủ
 */
export function webWritePrompt(basePrompt: string): string {
  return `${basePrompt}\n\n${WEB_WRITE_OPENING_INSTRUCTION}\n\n${WEB_WRITE_JSON_INSTRUCTION}`;
}

/** Biến môi trường các công tắc viết web đọc. */
type WebWriterEnv = Record<string, string | undefined>;

/**
 * Daily có nhường việc viết chuyện đời cho web không (chủ kênh bật LIFE_WRITER_SOURCE=web).
 * @param env - biến môi trường
 * @returns true nếu chỉ web được viết chuyện đời
 */
export function lifeWritesOnWeb(env: WebWriterEnv = process.env): boolean {
  return env.LIFE_WRITER_SOURCE === LIFE_WRITER_SOURCE_WEB;
}

/**
 * Truyện web viết xong có tự duyệt để dựng không; mặc định giữ ở nháp chờ chủ kênh đọc.
 * @param env - biến môi trường
 * @returns true nếu tự duyệt
 */
export function webStoryAutoApproves(env: WebWriterEnv = process.env): boolean {
  return env.WEB_WRITER_AUTO_APPROVE === WEB_WRITER_AUTO_APPROVE_ON;
}

/**
 * Đọc một hồi web trả về: bắt buộc có JSON truyện và đủ dài, để không lưu chữ lấy nhầm lúc web chưa viết xong.
 * @param answer - nguyên văn câu trả lời
 * @returns truyện của hồi đó
 */
export function parseWebAnswer(answer: string): PastedStory {
  if (!PASTED_STORY_KEY.test(answer)) {
    throw new Error(WEB_ANSWER_NO_JSON_ERROR);
  }

  const story = parsePastedStory(answer);
  if (wordCount(story.content) < WEB_PART_MIN_WORDS) {
    throw new Error(WEB_ANSWER_SHORT_ERROR);
  }

  return story;
}

/**
 * Chương có còn đang được giữ cho lượt viết trước không.
 * @param claimedAt - lúc nhận việc
 * @param now - bây giờ
 * @returns true nếu chưa quá hạn giữ
 */
export function isWebWriteLeaseFresh(claimedAt: Date, now: Date): boolean {
  const age = now.getTime() - claimedAt.getTime();

  return age < WEB_WRITE_LEASE_MS;
}

/**
 * Khoá `app_settings` giữ một chương.
 * @param chapterId - chương
 * @returns khoá
 */
function leaseKeyOf(chapterId: number): string {
  return `${WEB_WRITE_LEASE_PREFIX}${chapterId}`;
}

/**
 * Khoá `app_settings` chứa bản nháp gom qua các hồi.
 * @param chapterId - chương
 * @returns khoá
 */
function draftKeyOf(chapterId: number): string {
  return `${WEB_WRITE_DRAFT_PREFIX}${chapterId}`;
}

/**
 * Giữ chương nếu chưa ai giữ hoặc lượt giữ cũ đã quá hạn; ghi nguyên tử để hai lượt không cùng lấy.
 * @param chapterId - chương
 * @returns true nếu giữ được
 */
async function claimLease(chapterId: number): Promise<boolean> {
  const staleBefore = new Date(Date.now() - WEB_WRITE_LEASE_MS);
  const claimed = await db().insert(appSettings)
    .values({ key: leaseKeyOf(chapterId), value: { claimedAt: new Date().toISOString() } })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: { claimedAt: new Date().toISOString() }, updatedAt: new Date() },
      setWhere: sql`${appSettings.updatedAt} < ${staleBefore.toISOString()}`,
    })
    .returning({ key: appSettings.key });

  return claimed.length > 0;
}

/** System prompt và góp ý gần đây của chủ kênh cho một bộ truyện. */
interface OwnerGuidanceInput {
  /** System prompt Writer. */
  system: string;
  /** Góp ý gần đây của chủ kênh, rỗng khi chưa có. */
  guidance: string;
}

/**
 * Nối góp ý gần đây của chủ kênh vào cuối system prompt, như đường viết bằng AI máy.
 * @param input - system prompt và góp ý
 * @returns system prompt, giữ nguyên khi chưa có góp ý
 */
export function withOwnerGuidance({ system, guidance }: OwnerGuidanceInput): string {
  if (!guidance) {
    return system;
  }

  return `${system}\n\n${WEB_WRITE_OWNER_GUIDANCE_TITLE}\n${guidance}`;
}

/**
 * Prompt hồi đầu của truyện đời: viết từng phần theo độ dài truyện (giống pipeline), trả JSON.
 * @param story - bộ truyện
 * @param chapter - chương cần viết
 * @returns prompt hồi đầu
 */
async function firstPartPrompt(story: Series, chapter: Chapter): Promise<string> {
  const life = { ...story, targetWords: await startLifeTarget(chapter.id) };
  const lifeAvoid = await loadLifeAvoid(story.id, chapter.number);
  const previous = await previousChapters(chapter);
  const base = chapterPrompt(life, previous, chapter, { partial: true, lifeAvoid });
  const lessons = await lessonsFor({ role: WEB_WRITE_LESSON_ROLE, channel: story.channel });
  const guidance = await ownerLearningForSeries(story.id);
  const system = withOwnerGuidance({ system: withCrewLessons({ text: base.system, lessons }), guidance });

  return webWritePrompt(`${system}\n\n${base.prompt}`);
}

/** Chương đã giữ kèm bộ truyện của nó. */
interface WebWriteCandidate {
  /** Chương cần viết. */
  chapter: Chapter;
  /** Bộ truyện chứa chương. */
  series: Series;
}

/**
 * Dựng prompt hồi đầu; lỗi thì trả khoá giữ chương để không treo 40 phút rồi ném lại lỗi.
 * @param candidate - chương đã giữ và bộ truyện
 * @returns prompt hồi đầu
 */
async function firstPartPromptOrRelease(candidate: WebWriteCandidate): Promise<string> {
  try {
    return await firstPartPrompt(candidate.series, candidate.chapter);
  } catch (error) {
    await db().delete(appSettings).where(eq(appSettings.key, leaseKeyOf(candidate.chapter.id)));

    throw error;
  }
}

/**
 * Chương chuyện đời đã có dàn ý mà chưa có truyện, theo thứ tự sẽ được viết.
 * @returns chương kèm bộ truyện, cũ trước
 */
export async function listWebWriteCandidates(): Promise<{ chapter: Chapter; series: Series }[]> {
  return db().select({ chapter: chapters, series })
    .from(chapters).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(series.genre, LIFE_GENRE), eq(chapters.status, WEB_WRITE_CHAPTER_STATUS), ne(chapters.outline, "")))
    .orderBy(asc(chapters.id));
}

/**
 * Đếm chương chờ duyệt (draft, chưa có dòng video nào) của từng bộ truyện; chương viết lại tuổi già đã có video held không tính.
 * @returns số chương chờ duyệt theo id bộ truyện; bộ không có chương chờ thì vắng mặt
 */
async function pendingDraftCounts(): Promise<Map<number, number>> {
  const drafts = await db().select({ id: chapters.id, seriesId: chapters.seriesId })
    .from(chapters).where(eq(chapters.status, ChapterStatus.Draft));
  const counts = new Map<number, number>();
  if (drafts.length === 0) {
    return counts;
  }

  const draftIds = drafts.map((draft) => draft.id);
  const withVideo = await db().select({ chapterId: videos.chapterId }).from(videos).where(inArray(videos.chapterId, draftIds));
  const videoChapterIdList = withVideo.map((row) => row.chapterId);
  const videoChapterIds = new Set(videoChapterIdList);
  for (const draft of drafts) {
    if (!videoChapterIds.has(draft.id)) {
      counts.set(draft.seriesId, (counts.get(draft.seriesId) ?? 0) + 1);
    }
  }

  return counts;
}

/**
 * Lấy chương chuyện đời đã có dàn ý mà chưa có truyện, giữ nó và trả prompt hồi đầu cho extension.
 * Chỉ giao khi chủ kênh đã chọn web làm nguồn viết (LIFE_WRITER_SOURCE=web); không thì daily viết, extension không có việc.
 * Bộ truyện đã có đủ MAX_PENDING_DRAFT_CHAPTERS chương chờ duyệt thì không giao thêm — chờ chủ kênh duyệt bớt.
 * @param env - biến môi trường
 * @returns việc viết, hoặc null khi web không phải nguồn viết hoặc không còn chương nào
 */
export async function claimNextWebWrite(env: WebWriterEnv = process.env): Promise<WebWriteJob | null> {
  if (!lifeWritesOnWeb(env)) {
    return null;
  }

  const candidates = await listWebWriteCandidates();
  const pendingBySeries = await pendingDraftCounts();
  for (const candidate of candidates) {
    const pendingCount = pendingBySeries.get(candidate.series.id) ?? 0;
    if (pendingCount >= MAX_PENDING_DRAFT_CHAPTERS) {
      continue;
    }

    const isHeld = await hasLifeElderRewriteHold(candidate.chapter.id);
    if (isHeld) {
      continue;
    }

    const claimed = await claimLease(candidate.chapter.id);
    if (!claimed) {
      continue;
    }

    const prompt = await firstPartPromptOrRelease(candidate);

    await recordWebWriteEvent({ chapterId: candidate.chapter.id, kind: WebWriteEventKind.Claimed });

    return { chapterId: candidate.chapter.id, title: candidate.chapter.title, prompt };
  }

  return null;
}

/**
 * Đọc bản nháp; hồi đầu luôn bắt đầu bản nháp mới (đổi web giữa chừng thì viết lại từ đầu).
 * @param webPart - hồi vừa nhận
 * @returns bản nháp trước hồi này
 */
async function draftBefore(webPart: WebWritePart): Promise<WebWriteDraft> {
  const empty: WebWriteDraft = { content: "", parts: 0, finalRequested: false };
  if (webPart.part <= 1) {
    return empty;
  }

  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, draftKeyOf(webPart.chapterId)));
  const saved = row?.value as WebWriteDraft | undefined;

  return saved ?? empty;
}

/**
 * Ghi bản nháp và gia hạn giữ chương cho hồi kế.
 * @param chapterId - chương
 * @param draft - bản nháp mới
 */
async function saveDraft(chapterId: number, draft: WebWriteDraft): Promise<void> {
  const now = new Date();
  await db().insert(appSettings).values({ key: draftKeyOf(chapterId), value: draft })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: draft, updatedAt: now } });
  await db().update(appSettings).set({ updatedAt: now }).where(eq(appSettings.key, leaseKeyOf(chapterId)));
}

/**
 * Đưa chương sang nháp chờ chủ kênh đọc và duyệt tay.
 * @param chapterId - chương
 * @returns undefined (chưa có video)
 */
async function markDraft(chapterId: number): Promise<undefined> {
  await db().update(chapters).set({ status: WEB_WRITE_DRAFT_STATUS, updatedAt: new Date() }).where(eq(chapters.id, chapterId));

  return undefined;
}

/**
 * Tiêu đề lưu cho chương: giữ tiêu đề YouTube của dàn ý; chỉ dùng tên web AI đặt khi chương chưa có tiêu đề.
 * @param chapter - chương
 * @param draft - bản nháp đầy đủ
 * @returns tiêu đề chương
 */
function outlineTitleOf(chapter: Chapter, draft: WebWriteDraft): string {
  const hasOutlineTitle = chapter.title.trim().length > 0;
  if (hasOutlineTitle) {
    return chapter.title;
  }

  const draftTitle = draft.title ?? "";
  const hasDraftTitle = draftTitle.trim().length > 0;
  if (hasDraftTitle) {
    return draftTitle;
  }

  return chapter.title;
}

/**
 * Lưu truyện đã đủ hồi rồi duyệt để dựng; dọn bản nháp và khoá giữ chương.
 * @param chapter - chương
 * @param draft - bản nháp đầy đủ
 * @returns id video được xếp dựng
 */
async function finishWebStory(chapter: Chapter, draft: WebWriteDraft): Promise<number | undefined> {
  const title = outlineTitleOf(chapter, draft);
  await saveOwnerChapterDraft({ chapterId: chapter.id, title, outline: chapter.outline, content: draft.content });
  const videoId = webStoryAutoApproves() ? await queueVideo(chapter.id, { ownerApproval: true }) : await markDraft(chapter.id);

  await db().delete(appSettings).where(eq(appSettings.key, draftKeyOf(chapter.id)));
  await db().delete(appSettings).where(eq(appSettings.key, leaseKeyOf(chapter.id)));

  return videoId ?? undefined;
}

/**
 * Chương còn chờ viết và không bị khoá viết lại tuổi già; không thì ném lỗi xung đột để extension bỏ chương.
 * @param chapter - chương đang nhận hồi
 * @throws {WebWriteConflictError} khi chương bị khoá hoặc đã có truyện từ nơi khác
 */
async function assertChapterAcceptsWebWrite(chapter: Chapter): Promise<void> {
  const isHeld = await hasLifeElderRewriteHold(chapter.id);
  if (isHeld) {
    throw new WebWriteConflictError(WEB_WRITE_HELD_ERROR);
  }

  const isWaiting = chapter.status === WEB_WRITE_CHAPTER_STATUS;
  if (!isWaiting) {
    throw new WebWriteConflictError(WEB_WRITE_NOT_WAITING_ERROR);
  }
}

function openingRewritePrompt(sentence: string): string {
  const request = `Đoạn mở vừa viết quay ngược thời gian ở câu: “${sentence}”. Viết lại TOÀN BỘ hồi đầu vừa rồi từ câu đầu tiên, giữ nhân vật, tình huống và độ dài.`;

  return [request, LIFE_SCENE_OPENING_RULE, WEB_WRITE_REWRITE_JSON_INSTRUCTION].join("\n\n");
}

interface OpeningReview {
  webPart: WebWritePart;
  chapter: Chapter;
  story: PastedStory;
  previous: WebWriteDraft;
}

async function requestOpeningRewrite({ webPart, chapter, story, previous }: OpeningReview): Promise<WebPartReply | null> {
  const isOpening = previous.parts === 0;
  const sentence = isOpening ? openingTimeJump(story.content) : null;
  if (sentence === null) {
    return null;
  }

  const quote = sentence.slice(0, LIFE_TIME_JUMP_QUOTE_CHARS);
  const partEvent = { chapterId: chapter.id, site: webPart.site, part: webPart.part, message: quote };
  const used = previous.openingRewrites ?? 0;
  if (used >= LIFE_OPENING_MAX_REWRITES) {
    await recordWebWriteEvent({ ...partEvent, kind: WebWriteEventKind.OpeningKept });
    await notify(`⚠️ Truyện "${escapeHtml(chapter.title)}" vẫn quay ngược thời gian ở đoạn mở sau ${used} lượt viết lại: “${escapeHtml(quote)}”. Studio vẫn nhận truyện, hãy đọc lại đoạn mở.`);

    return null;
  }

  const prompt = openingRewritePrompt(quote);
  await saveDraft(chapter.id, { ...previous, openingRewrites: used + 1, lastPart: webPart.part, nextPrompt: prompt });
  await recordWebWriteEvent({ ...partEvent, kind: WebWriteEventKind.OpeningRewrite });

  return { done: false, prompt, words: 0 };
}

/**
 * Nhận một hồi từ web AI: gom vào bản nháp, rồi hoặc giao prompt hồi kế (cùng khung chat), hoặc lưu và dựng.
 * @param webPart - hồi vừa nhận
 * @returns bước kế tiếp cho extension
 */
export async function submitWebPart(webPart: WebWritePart): Promise<WebPartReply> {
  const [chapter] = await db().select().from(chapters).where(eq(chapters.id, webPart.chapterId));
  if (!chapter) {
    throw new Error("Không tìm thấy chương.");
  }

  await assertChapterAcceptsWebWrite(chapter);
  const story = parseWebAnswer(webPart.answer);
  const previous = await draftBefore(webPart);
  const isResent = webPart.part > 1 && (previous.lastPart ?? 0) >= webPart.part && Boolean(previous.nextPrompt);
  if (isResent) {
    return { done: false, prompt: previous.nextPrompt, words: wordCount(previous.content) };
  }

  const rewrite = await requestOpeningRewrite({ webPart, chapter, story, previous });
  if (rewrite) {
    return rewrite;
  }

  const fresh = dropRepeatedParagraphs(previous.content, story.content);
  const content = [previous.content, fresh].filter(Boolean).join("\n\n");
  const title = previous.title ?? story.title;
  const draft: WebWriteDraft = { title, content, parts: previous.parts + 1, finalRequested: previous.finalRequested };
  const target = await readLifeTarget({ chapterId: chapter.id, hasStarted: true });
  const words = wordCount(content);
  const plan = planNextWebPart({ words, parts: draft.parts, target, finalRequested: draft.finalRequested, maxParts: maxContinues(target) + 1 });
  const partEvent = { chapterId: chapter.id, site: webPart.site, part: webPart.part, words };

  await recordWebWriteEvent({ ...partEvent, kind: WebWriteEventKind.PartAccepted });
  if (plan.done) {
    const videoId = await finishWebStory(chapter, draft);

    await recordWebWriteEvent({ ...partEvent, kind: WebWriteEventKind.Finished });

    return { done: true, videoId, words };
  }

  const prompt = `${lifeContinueTask(words, target)}\n\n${WEB_WRITE_PART_JSON_INSTRUCTION}`;

  await saveDraft(chapter.id, { ...draft, finalRequested: plan.finalPart, lastPart: webPart.part, nextPrompt: prompt });

  return { done: false, prompt, words };
}

/**
 * Bộ chuyện đời đang giao cho extension viết trên web: daily vẫn lên dàn ý nhưng không viết bằng AI máy.
 * @param seriesId - bộ truyện
 * @returns true nếu daily phải nhường
 */
export async function webWritesSeries(seriesId: number): Promise<boolean> {
  if (!lifeWritesOnWeb()) {
    return false;
  }

  const [owner] = await db().select({ genre: series.genre }).from(series).where(eq(series.id, seriesId));
  const isLife = owner?.genre === LIFE_GENRE;

  return isLife;
}
