import { and, asc, count, eq, like, lt, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { DETECTIVE_CHANNEL_KEY } from "@/lib/detective/detective-story";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import type { Book } from "./book-shelf";
import type { StoredDraft, WrittenEpisode } from "./write-script";

/** Số tập chưa đăng tối đa; đủ thì máy nghỉ viết chờ chủ kênh. */
const MAX_WAITING_EPISODES = 2;
const DRAFT_KEY_PREFIX = "detectiveDraft:";
const STRANDED_MINUTES = 30;
/** Khoá giao dịch của việc thêm tập trinh thám. */
const STORE_LOCK = 1_000_710;

/** Tập viết xong kèm cuốn gốc. */
export type StoreRequest = WrittenEpisode & {
  /** Cuốn vừa kể. */
  book: Book;
};

type Connection = ReturnType<typeof db>;

const draftKey = (bookKey: string) => `${DRAFT_KEY_PREFIX}${bookKey}`;

async function detectiveSeries(connection: Connection = db()) {
  const [owner] = await connection.select({ id: series.id, autopilot: series.autopilot }).from(series)
    .where(eq(series.channel, DETECTIVE_CHANNEL_KEY)).orderBy(asc(series.id)).limit(1);
  if (!owner) {
    throw new Error("Chưa có bộ truyện của kênh trinh thám.");
  }

  return owner;
}

/**
 * Đọc nút "Tạm dừng kênh" của bộ trinh thám.
 * @returns true khi kênh đang bật
 */
export async function isChannelOn(): Promise<boolean> {
  const owner = await detectiveSeries();

  return owner.autopilot;
}

/**
 * Xem có được viết tập mới không.
 * @returns lý do nghỉ, hoặc null khi được viết
 */
export async function writerBlock(): Promise<string | null> {
  const owner = await detectiveSeries();
  if (!owner.autopilot) {
    return "Kênh đang tạm dừng.";
  }

  const isWaiting = notInArray(videos.status, [ChapterVideoStatus.Published, ChapterVideoStatus.Held]);
  const [{ waiting }] = await db().select({ waiting: count() }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(and(eq(chapters.seriesId, owner.id), isWaiting));

  return waiting >= MAX_WAITING_EPISODES ? `Đang có ${waiting} tập chưa đăng.` : null;
}

/**
 * Đọc sổ theo dõi của mọi cuốn.
 * @returns bản viết dở theo mã sách
 */
export async function loadDrafts(): Promise<Record<string, StoredDraft>> {
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(like(appSettings.key, `${DRAFT_KEY_PREFIX}%`));
  const entries = rows.map(({ key, value }) => [key.slice(DRAFT_KEY_PREFIX.length), value as StoredDraft] as const);

  return Object.fromEntries(entries);
}

/**
 * Cất bản viết dở của một cuốn.
 * @param bookKey - mã sách
 * @param draft - bản viết dở và số lượt hỏng
 * @param connection - kết nối của giao dịch, nếu có
 */
export async function saveDraft(bookKey: string, draft: StoredDraft, connection: Connection = db()): Promise<void> {
  await connection.insert(appSettings).values({ key: draftKey(bookKey), value: draft })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: draft, updatedAt: new Date() } });
}

/**
 * Cất tập viết xong thành một chương đã duyệt và một video chờ dựng. Không đăng gì.
 * @param episode - cuốn, tiêu đề và kịch bản
 * @returns mã video
 * @throws Error khi cuốn này đã có chương
 */
export async function storeEpisode({ book, title, content }: StoreRequest): Promise<number> {
  return withReservedTransaction(async (connection) => {
    await connection.execute(sql`select pg_advisory_xact_lock(${STORE_LOCK})`);
    const [existing] = await connection.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, draftKey(book.key)));
    const record = existing?.value as StoredDraft | undefined;
    if (record?.chapterId !== undefined) {
      throw new Error("Cuốn này đã có chương.");
    }

    const { id: seriesId } = await detectiveSeries(connection);
    const [{ last }] = await connection.select({ last: sql<number>`coalesce(max(${chapters.number}), 0)::int` }).from(chapters).where(eq(chapters.seriesId, seriesId));
    const outline = `${book.title}, ${book.author} (${book.year}). Kể lại từ ${book.originalTitle}.`;
    const [chapter] = await connection.insert(chapters).values({ seriesId, number: last + 1, title, outline, content, status: ChapterStatus.Approved }).returning({ id: chapters.id });
    const [video] = await connection.insert(videos).values({ chapterId: chapter.id, visualFormat: VisualFormat.SCENES }).returning({ id: videos.id });

    await saveDraft(book.key, { failures: 0, chapterId: chapter.id }, connection);

    return video.id;
  });
}

/**
 * Tìm video trinh thám chờ đã lâu mà không máy dựng nào nhận, kể cả video lượt 1 trả về mà lượt 2 không gọi được.
 * @returns mã các video cần gọi lại
 */
export async function strandedVideos(): Promise<number[]> {
  const owner = await detectiveSeries();
  const isOld = lt(videos.updatedAt, sql`now() - make_interval(mins => ${STRANDED_MINUTES}::integer)`);
  const rows = await db().select({ id: videos.id }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(and(eq(chapters.seriesId, owner.id), eq(chapters.status, ChapterStatus.Approved), eq(videos.status, ChapterVideoStatus.Queued), isOld))
    .orderBy(asc(videos.id));

  return rows.map(({ id }) => id);
}
