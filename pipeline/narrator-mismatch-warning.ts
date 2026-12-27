import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { notify, WEB_URL } from "@/lib/notify";
import { LIFE_FEMALE_FIRST_PERSON_MESSAGE } from "@/lib/story/constants/life-elder.constant";
import { hasFemaleFirstPersonNarration } from "@/lib/story/life-elder";
import { hasRecordedNarration } from "./recorded-narration";
import { metaPatchSql } from "./video-meta";

/** Chương và video cần soi ngôi kể trước khi dựng. */
export interface NarratorMismatchWarningInput {
  /** Video đang dựng. */
  videoId: number;
  /** Số chương, dùng trong tin báo chủ kênh. */
  chapterNumber: number;
  /** Nội dung chương gốc. */
  content: string;
  /** Cảnh báo đã ghi ở lượt dựng trước; có thì không báo lại. */
  previousWarning?: string;
}

/**
 * Cảnh báo không chặn: chương có vẻ kể ngôi thứ nhất của nhân vật nữ trong khi người dẫn là giọng nam.
 * Ghi vào meta video và báo chủ kênh đúng một lần; render vẫn tiếp tục. Video dùng bản thu của chủ kênh thì bỏ qua.
 * @param chapterToRender - video, chương và cảnh báo đã ghi trước đó
 * @returns true khi lượt này vừa ghi và báo cảnh báo mới
 */
export async function warnFemaleFirstPersonNarration(chapterToRender: NarratorMismatchWarningInput): Promise<boolean> {
  const { videoId, chapterNumber, content, previousWarning } = chapterToRender;
  const alreadyWarned = Boolean(previousWarning);
  const hasNoContent = !content;
  const isSkipped = alreadyWarned || hasNoContent;
  if (isSkipped || !hasFemaleFirstPersonNarration({ content })) {
    return false;
  }

  if (await hasRecordedNarration(videoId)) {
    return false;
  }

  console.warn(`Video #${videoId} chương ${chapterNumber}: ${LIFE_FEMALE_FIRST_PERSON_MESSAGE}`);
  await db().update(videos).set({ meta: metaPatchSql({ narratorMismatchWarning: LIFE_FEMALE_FIRST_PERSON_MESSAGE }) }).where(eq(videos.id, videoId));
  await notify(`⚠️ <b>Chương ${chapterNumber}</b> (video #${videoId}) ${LIFE_FEMALE_FIRST_PERSON_MESSAGE}\n👉 ${WEB_URL}/videos/${videoId}`);

  return true;
}
