import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, type Series } from "@/db/schema";
import { isLifeStory, LIFE_LEGACY_TARGET_WORDS, LIFE_TARGET_WORDS } from "./life";

const LIFE_TARGET_KEY_PREFIX = "lifeTargetWords:";

/** Chương cần hỏi mục tiêu số từ. */
export interface LifeTargetQuery {
  /** Chương. */
  chapterId: number;
  /** Truyện đã viết hoặc đang viết dở. */
  hasStarted: boolean;
}

/** Khoá `app_settings` giữ mục tiêu số từ của một chương. */
export function lifeTargetKey(chapterId: number): string {
  return `${LIFE_TARGET_KEY_PREFIX}${chapterId}`;
}

/** Mục tiêu đã ghi; truyện bắt đầu trước khi có bản ghi giữ mục tiêu cũ, truyện chưa viết theo mục tiêu mới. */
export async function readLifeTarget({ chapterId, hasStarted }: LifeTargetQuery): Promise<number> {
  const rows = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, lifeTargetKey(chapterId)));
  const stored = rows.at(0)?.value as number | undefined;
  const fallback = hasStarted ? LIFE_LEGACY_TARGET_WORDS : LIFE_TARGET_WORDS;

  return stored ?? fallback;
}

/** Ghi mục tiêu hiện hành khi một truyện được viết từ đầu, để các lượt sau không đổi độ dài giữa chừng. */
export async function startLifeTarget(chapterId: number): Promise<number> {
  const value = LIFE_TARGET_WORDS;
  await db().insert(appSettings).values({ key: lifeTargetKey(chapterId), value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });

  return value;
}

/** Bộ truyện kèm độ dài của đúng chương đang viết. */
export interface StoryLifeTarget {
  /** Bộ truyện theo cấu hình. */
  story: Series;
  /** Chương đang viết. */
  chapterId: number;
  /** Truyện được viết lại từ đầu nên nhận mục tiêu hiện hành. */
  startsNewStory: boolean;
}

/** Chuyện đời lấy độ dài theo mục tiêu ghi cho từng truyện; thể loại khác giữ cấu hình của bộ. */
export async function sizedLifeStory({ story, chapterId, startsNewStory }: StoryLifeTarget): Promise<Series> {
  if (!isLifeStory(story)) {
    return story;
  }

  const targetWords = startsNewStory ? await startLifeTarget(chapterId) : await readLifeTarget({ chapterId, hasStarted: true });

  return { ...story, targetWords };
}
