import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series } from "@/db/schema";
import { saveOwnerChapterDraft } from "./chapter-edits";
import { WEB_WRITE_CHAPTER_STATUS, WEB_WRITE_JSON_INSTRUCTION, WEB_WRITE_LEASE_MS, WEB_WRITE_LEASE_PREFIX } from "./constants/web-writer.constant";
import { LIFE_GENRE } from "./life";
import { parsePastedStory } from "./pasted-story";
import { manualPromptOf, previousChapters } from "./service";
import { queueVideo } from "./videos";

/** Việc viết giao cho extension. */
export interface WebWriteJob {
  /** Chương cần viết. */
  chapterId: number;
  /** Tên chương hiện tại. */
  title: string;
  /** Prompt dán lên web AI, đã kèm luật trả JSON. */
  prompt: string;
}

/** Kết quả extension gửi về. */
export interface WebWriteResult {
  /** Chương đã nhận việc. */
  chapterId: number;
  /** Nguyên văn câu trả lời của web AI. */
  answer: string;
}

/**
 * Prompt cho web AI: prompt viết thường + luật trả một JSON.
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
      setWhere: sql`${appSettings.updatedAt} < ${staleBefore}`,
    })
    .returning({ key: appSettings.key });

  return claimed.length > 0;
}

/**
 * Lấy chương chuyện đời đã có dàn ý mà chưa có truyện, giữ nó và trả prompt cho extension.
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

    const previous = await previousChapters(candidate.chapter);
    const prompt = webWritePrompt(manualPromptOf(candidate.series, previous, candidate.chapter));

    return { chapterId: candidate.chapter.id, title: candidate.chapter.title, prompt };
  }

  return null;
}

/**
 * Lưu truyện web AI viết rồi duyệt để dựng; nhả khoá giữ chương.
 * @param webAnswer - chương và câu trả lời
 * @returns id video được xếp dựng
 */
export async function submitWebWrite(webAnswer: WebWriteResult): Promise<number | undefined> {
  const story = parsePastedStory(webAnswer.answer);
  const [chapter] = await db().select().from(chapters).where(eq(chapters.id, webAnswer.chapterId));
  if (!chapter) {
    throw new Error("Không tìm thấy chương.");
  }

  const title = story.title ?? chapter.title;
  await saveOwnerChapterDraft({ chapterId: chapter.id, title, outline: chapter.outline, content: story.content });
  const videoId = await queueVideo(chapter.id, { ownerApproval: true });

  await db().delete(appSettings).where(eq(appSettings.key, leaseKeyOf(chapter.id)));

  return videoId;
}
