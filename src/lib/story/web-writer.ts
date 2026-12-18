import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, type Chapter, type Series } from "@/db/schema";
import { saveOwnerChapterDraft } from "./chapter-edits";
import {
  WEB_WRITE_CHAPTER_STATUS, WEB_WRITE_DRAFT_PREFIX, WEB_WRITE_JSON_INSTRUCTION, WEB_WRITE_LEASE_MS, WEB_WRITE_LEASE_PREFIX,
  WEB_WRITE_PART_JSON_INSTRUCTION,
} from "./constants/web-writer.constant";
import { LIFE_GENRE, lifeContinueTask, lifeTargetWords } from "./life";
import { parsePastedStory } from "./pasted-story";
import { chapterPrompt, dropRepeatedParagraphs, maxContinues, wordCount } from "./prompts";
import { loadLifeAvoid, previousChapters } from "./service";
import { queueVideo } from "./videos";
import { planNextWebPart } from "./web-writer-parts";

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
}

/**
 * Prompt hồi đầu cho web AI: prompt viết thường + luật trả một JSON.
 * @param basePrompt - prompt viết chương
 * @returns prompt đầy đủ
 */
export function webWritePrompt(basePrompt: string): string {
  return `${basePrompt}\n\n${WEB_WRITE_JSON_INSTRUCTION}`;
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

/**
 * Prompt hồi đầu của truyện đời: viết từng phần theo độ dài truyện (giống pipeline), trả JSON.
 * @param story - bộ truyện
 * @param chapter - chương cần viết
 * @returns prompt hồi đầu
 */
async function firstPartPrompt(story: Series, chapter: Chapter): Promise<string> {
  const life = { ...story, targetWords: lifeTargetWords(chapter.number) };
  const lifeAvoid = await loadLifeAvoid(story.id, chapter.number);
  const previous = await previousChapters(chapter);
  const base = chapterPrompt(life, previous, chapter, { partial: true, lifeAvoid });

  return webWritePrompt(`${base.system}\n\n${base.prompt}`);
}

/**
 * Lấy chương chuyện đời đã có dàn ý mà chưa có truyện, giữ nó và trả prompt hồi đầu cho extension.
 * @returns việc viết, hoặc null khi không còn chương nào
 */
export async function claimNextWebWrite(): Promise<WebWriteJob | null> {
  const candidates = await db().select({ chapter: chapters, series })
    .from(chapters).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(series.genre, LIFE_GENRE), eq(chapters.status, WEB_WRITE_CHAPTER_STATUS), ne(chapters.outline, "")))
    .orderBy(asc(chapters.id));
  for (const candidate of candidates) {
    const claimed = await claimLease(candidate.chapter.id);
    if (!claimed) {
      continue;
    }

    const prompt = await firstPartPrompt(candidate.series, candidate.chapter);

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
 * Lưu truyện đã đủ hồi rồi duyệt để dựng; dọn bản nháp và khoá giữ chương.
 * @param chapter - chương
 * @param draft - bản nháp đầy đủ
 * @returns id video được xếp dựng
 */
async function finishWebStory(chapter: Chapter, draft: WebWriteDraft): Promise<number | undefined> {
  const title = draft.title ?? chapter.title;
  await saveOwnerChapterDraft({ chapterId: chapter.id, title, outline: chapter.outline, content: draft.content });
  const videoId = await queueVideo(chapter.id, { ownerApproval: true });

  await db().delete(appSettings).where(eq(appSettings.key, draftKeyOf(chapter.id)));
  await db().delete(appSettings).where(eq(appSettings.key, leaseKeyOf(chapter.id)));

  return videoId ?? undefined;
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

  const story = parsePastedStory(webPart.answer);
  const previous = await draftBefore(webPart);
  const fresh = dropRepeatedParagraphs(previous.content, story.content);
  const content = [previous.content, fresh].filter(Boolean).join("\n\n");
  const title = previous.title ?? story.title;
  const draft: WebWriteDraft = { title, content, parts: previous.parts + 1, finalRequested: previous.finalRequested };
  const target = lifeTargetWords(chapter.number);
  const words = wordCount(content);
  const plan = planNextWebPart({ words, parts: draft.parts, target, finalRequested: draft.finalRequested, maxParts: maxContinues(target) + 1 });
  if (plan.done) {
    const videoId = await finishWebStory(chapter, draft);

    return { done: true, videoId, words };
  }

  await saveDraft(chapter.id, { ...draft, finalRequested: plan.finalPart });
  const prompt = `${lifeContinueTask(words, target)}\n\n${WEB_WRITE_PART_JSON_INSTRUCTION}`;

  return { done: false, prompt, words };
}
