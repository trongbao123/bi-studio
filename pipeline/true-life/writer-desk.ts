import { and, asc, countDistinct, eq, inArray, like, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type VideoMeta } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { LIFE_GENRE } from "@/lib/story/life";
import { DRAFT_KEY_PREFIX, LIFE_CHANNEL_KEY, MAX_WAITING_EPISODES, STORE_LOCK, STRANDED_MINUTES } from "./constants/true-life.constant";
import type { ShelfRecord, TrueStory } from "./story-shelf";
import type { ArticleSources } from "./story-sources";
import type { Draft } from "./write-script";

type Connection = ReturnType<typeof db>;

/** Sổ nháp của một chuyện: phần đã viết và số lần hỏng. */
export interface StoryRecord extends Draft, ShelfRecord {
  /** Lỗi của lượt viết gần nhất. */
  lastError?: string;
  /** Bài nguồn đã lọc sẵn do người nạp; dữ liệu từ DB, phải kiểm trước khi dùng. */
  reading?: ArticleSources;
}

/** Tập kẹt ở trạng thái hỏng hoặc bị giữ, cần chủ kênh xử. */
export interface StuckEpisode {
  /** Mã video. */
  id: number;
  /** Trạng thái video. */
  status: string;
  /** Lần video đổi gần nhất, để tập dựng lại rồi kẹt tiếp được nhắn lại. */
  updatedAt: Date;
}

/** Tập đã viết xong chờ cất. */
export interface StoreRequest {
  /** Chuyện trên kệ. */
  story: TrueStory;
  /** Tên tập. */
  title: string;
  /** Lời kể liền mạch. */
  content: string;
}

interface NoticeMark {
  key: string;
  mark: string;
}

interface DraftWrite {
  storyKey: string;
  draft: StoryRecord;
  connection?: Connection;
}

const isTrueLifeVideo = sql`${videos}.meta ? 'trueLife'`;

// Chương duyệt lại có nhiều video; đã đăng một bản thì các bản cũ không còn chiếm chỗ.
const isUnpublishedChapter = sql`not exists (select 1 from videos released where released.chapter_id=${chapters.id} and released.status=${ChapterVideoStatus.Published})`;

function draftKey(storyKey: string): string {
  return `${DRAFT_KEY_PREFIX}${storyKey}`;
}

async function lifeSeries(connection: Connection = db()): Promise<{ id: number; autopilot: boolean }> {
  const isLifeSeries = and(eq(series.channel, LIFE_CHANNEL_KEY), eq(series.genre, LIFE_GENRE));
  const rows = await connection.select({ id: series.id, autopilot: series.autopilot }).from(series).where(isLifeSeries).orderBy(asc(series.id)).limit(1);
  const row = rows.at(0);
  if (!row) {
    throw new Error("Chưa có bộ truyện đời thường của kênh.");
  }

  return row;
}

/** Kênh còn bật tự chạy. */
export async function isChannelOn(): Promise<boolean> {
  const { autopilot } = await lifeSeries();

  return autopilot;
}

/** Lý do máy nghỉ viết lượt này; null là được viết. */
export async function writerBlock(): Promise<string | null> {
  const { id: seriesId, autopilot } = await lifeSeries();
  if (!autopilot) {
    return "Kênh đang tạm dừng.";
  }

  const isWaiting = and(eq(chapters.seriesId, seriesId), isUnpublishedChapter, isTrueLifeVideo);
  const [{ waiting }] = await db().select({ waiting: countDistinct(videos.chapterId) }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id)).where(isWaiting);
  if (waiting >= MAX_WAITING_EPISODES) {
    return `Đang có ${waiting} tập chưa đăng.`;
  }

  return null;
}

/** Tập chuyện thật đang hỏng hoặc bị giữ, theo thứ tự mã video. */
export async function stuckEpisodes(): Promise<StuckEpisode[]> {
  const { id: seriesId } = await lifeSeries();
  const isBroken = inArray(videos.status, [ChapterVideoStatus.Failed, ChapterVideoStatus.Held]);
  const isStuck = and(eq(chapters.seriesId, seriesId), isUnpublishedChapter, isBroken, isTrueLifeVideo);
  const rows = await db().select({ id: videos.id, status: videos.status, updatedAt: videos.updatedAt }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id)).where(isStuck).orderBy(asc(videos.id));

  return rows;
}

/** Dấu của tin đã nhắn chủ kênh lần trước; null khi chưa nhắn. */
export async function loadNotice(key: string): Promise<string | null> {
  const rows = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));
  const value = rows.at(0)?.value;
  const mark = typeof value === "string" ? value : null;

  return mark;
}

/** Ghi dấu của tin vừa nhắn. */
export async function saveNotice({ key, mark }: NoticeMark): Promise<void> {
  const row = { value: mark, updatedAt: new Date() };
  await db()
    .insert(appSettings)
    .values({ key, ...row })
    .onConflictDoUpdate({ target: appSettings.key, set: row });
}

/** Xoá dấu để lần sau gặp lại thì nhắn lại. */
export async function dropNotice(key: string): Promise<void> {
  await db().delete(appSettings).where(eq(appSettings.key, key));
}

/** Video chuyện thật đã xếp hàng quá lâu mà chưa được dựng. */
export async function strandedVideos(): Promise<number[]> {
  const { id: seriesId } = await lifeSeries();
  const isOld = lt(videos.updatedAt, sql`now() - make_interval(mins => ${STRANDED_MINUTES}::integer)`);
  const isStranded = and(eq(chapters.seriesId, seriesId), eq(chapters.status, ChapterStatus.Approved), eq(videos.status, ChapterVideoStatus.Queued), isTrueLifeVideo, isOld);
  const rows = await db().select({ id: videos.id }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id)).where(isStranded).orderBy(asc(videos.id));
  const videoIds = rows.map((row) => row.id);

  return videoIds;
}

/** Sổ nháp của mọi chuyện, khoá theo mã chuyện. */
export async function loadDrafts(): Promise<Record<string, StoryRecord>> {
  const isDraft = like(appSettings.key, `${DRAFT_KEY_PREFIX}%`);
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(isDraft);
  const entries = rows.map((row): [string, StoryRecord] => [row.key.slice(DRAFT_KEY_PREFIX.length), row.value as StoryRecord]);
  const drafts = Object.fromEntries(entries);

  return drafts;
}

/** Ghi sổ nháp của một chuyện. */
export async function saveDraft({ storyKey, draft, connection = db() }: DraftWrite): Promise<void> {
  const row = { value: draft, updatedAt: new Date() };
  await connection
    .insert(appSettings)
    .values({ key: draftKey(storyKey), ...row })
    .onConflictDoUpdate({ target: appSettings.key, set: row });
}

function markedMeta(story: TrueStory): VideoMeta {
  const trueLife = { key: story.key, sources: [...story.sources] };

  return { trueLife } as VideoMeta;
}

/**
 * Cất chương đã duyệt cùng video radio mang dấu chuyện có thật; trả mã video.
 * Meta lúc mới cất chỉ có dấu đó, khâu dựng điền tiêu đề và mô tả sau (`normalizeMeta` ở `src/lib/flow/progress.ts` chịu được meta dở).
 */
export async function storeEpisode({ story, title, content }: StoreRequest): Promise<number> {
  return withReservedTransaction(async (connection) => {
    await connection.execute(sql`select pg_advisory_xact_lock(${STORE_LOCK})`);
    const stored = await connection.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, draftKey(story.key)));
    const record = stored.at(0)?.value as StoryRecord | undefined;
    if (record?.chapterId !== undefined) {
      throw new Error("Chuyện này đã có chương.");
    }

    const { id: seriesId } = await lifeSeries(connection);
    const [{ last }] = await connection.select({ last: sql<number>`coalesce(max(${chapters.number}), 0)::int` }).from(chapters).where(eq(chapters.seriesId, seriesId));
    const row = { seriesId, number: last + 1, title, outline: story.summary, content, status: ChapterStatus.Approved };
    const [chapter] = await connection.insert(chapters).values(row).returning({ id: chapters.id });
    const meta = markedMeta(story);
    const [video] = await connection.insert(videos).values({ chapterId: chapter.id, visualFormat: VisualFormat.RADIO, meta }).returning({ id: videos.id });

    await saveDraft({ storyKey: story.key, draft: { sections: [], failures: 0, chapterId: chapter.id }, connection });

    return video.id;
  });
}
