import { eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, type Series } from "@/db/schema";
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
  /** Mục tiêu đã nhận cho lượt viết lại theo góp ý, dùng cho mọi bước của lượt đó. */
  rewriteTarget?: number;
}

/** Chuyện đời lấy độ dài theo mục tiêu ghi cho từng truyện; thể loại khác giữ cấu hình của bộ. */
export async function sizedLifeStory({ story, chapterId, startsNewStory, rewriteTarget }: StoryLifeTarget): Promise<Series> {
  if (!isLifeStory(story)) {
    return story;
  }

  if (rewriteTarget) {
    return { ...story, targetWords: rewriteTarget };
  }

  const targetWords = startsNewStory ? await startLifeTarget(chapterId) : await readLifeTarget({ chapterId, hasStarted: true });

  return { ...story, targetWords };
}

/** Chủ kênh tự nhập truyện vào chương đang trống thì đó là truyện mới. */
export async function rememberNewStoryTarget(chapterId: number): Promise<void> {
  const rows = await db().select({ content: chapters.content }).from(chapters).where(eq(chapters.id, chapterId));
  const isEmpty = rows.at(0)?.content.trim() === "";
  if (isEmpty) {
    await startLifeTarget(chapterId);
  }
}

/** Câu ghi mục tiêu số từ để chạy chung giao dịch với việc ghi truyện. */
export function lifeTargetUpsert({ chapterId, words }: { chapterId: number; words: number }): SQL {
  return sql`insert into app_settings(key,value) values (${lifeTargetKey(chapterId)},to_jsonb(${words}::integer))
    on conflict(key) do update set value=excluded.value,updated_at=now()`;
}
