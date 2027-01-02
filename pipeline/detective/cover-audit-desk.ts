import { and, asc, eq, exists, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE } from "@/lib/detective/detective-story";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import { ChapterUploadStatus } from "@/lib/story/enums/ChapterUploadStatus.enum";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import type { AuditMark } from "./cover-audit-policy";

/** Một tập trinh thám đang chờ duyệt, chưa lên YouTube. */
export interface PendingCover {
  /** Khoá `videos.id`; mọi lệnh ghi sau đó lọc theo nó. */
  videoId: number;
  /** Tiêu đề đang hiện. */
  title: string;
  /** Kịch bản đã duyệt của chương. */
  script: string;
  /** Mã asset ảnh bìa đang dùng. */
  thumbnailId: number | null;
  /** Dấu soát lần trước. */
  mark: AuditMark | undefined;
}

/** Dấu soát cần ghi cho một video. */
export interface AuditMarkWrite {
  /** Khoá `videos.id` của hàng nhận dấu; hàng đã rời trạng thái chờ duyệt thì không ghi. */
  videoId: number;
  /** Dấu soát. */
  mark: AuditMark;
}

/** Ảnh bìa mới cùng điều kiện video chưa đổi kể từ lúc đọc. */
export interface CoverReplacement extends AuditMarkWrite {
  /** Mã asset ảnh bìa lúc đọc. */
  thumbnailId: number | null;
  /** Tiêu đề lúc đọc. */
  title: string;
  /** Mã asset ảnh bìa mới. */
  assetId: number;
}

type PendingRow = Pick<typeof videos.$inferSelect, "meta" | "assets"> & {
  videoId: number;
  script: string;
};

const isStillPending = () =>
  and(
    eq(videos.status, ChapterVideoStatus.AwaitingApproval),
    eq(videos.uploadStatus, ChapterUploadStatus.None),
    isNull(videos.youtubeVideoId),
  );

const markedMeta = (mark: AuditMark) => {
  const value = JSON.stringify(mark);

  return sql`jsonb_set(coalesce(${videos.meta}, '{}'::jsonb), array['coverAudit'], ${value}::text::jsonb)`;
};

function isDetectiveChapter(): SQL {
  const isDetective = or(eq(series.channel, DETECTIVE_CHANNEL_KEY), eq(series.genre, DETECTIVE_GENRE));
  const chapter = db()
    .select({ id: chapters.id })
    .from(chapters)
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(chapters.id, videos.chapterId), isDetective));

  return exists(chapter);
}

/**
 * Các tập trinh thám đang chờ duyệt mà chưa đụng tới YouTube, cũ trước mới sau.
 * @returns danh sách tập có thể soát bìa
 */
export async function pendingCovers(): Promise<PendingCover[]> {
  const isApproved = eq(chapters.status, ChapterStatus.Approved);
  const rows = await db()
    .select({ videoId: videos.id, meta: videos.meta, assets: videos.assets, script: chapters.content })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(and(isStillPending(), isApproved, isDetectiveChapter()))
    .orderBy(asc(videos.id));

  return rows.map(toPendingCover);
}

function toPendingCover({ videoId, meta, assets, script }: PendingRow): PendingCover {
  const title = meta?.title ?? "";
  const storedAssets: Partial<Record<string, number>> = assets;
  const thumbnailId = storedAssets["thumbnail.jpg"] ?? null;
  const mark = meta?.coverAudit;

  return { videoId, title, script, thumbnailId, mark };
}

/**
 * Ghi dấu soát, chỉ khi video vẫn đang chờ duyệt.
 * @param write - video và dấu soát
 * @returns `false` khi video không còn chờ duyệt nên không ghi gì
 */
export async function saveAuditMark({ videoId, mark }: AuditMarkWrite): Promise<boolean> {
  const rows = await db()
    .update(videos)
    .set({ meta: markedMeta(mark) })
    .where(and(eq(videos.id, videoId), isStillPending()))
    .returning({ id: videos.id });

  return rows.length > 0;
}

/**
 * Trỏ video sang ảnh bìa mới bằng một UPDATE có điều kiện.
 * @param replacement - ảnh mới, dấu soát và trạng thái lúc đọc
 * @returns `false` khi video đã đăng, đã đổi tiêu đề hoặc đã đổi bìa
 */
export async function replaceCover({ videoId, thumbnailId, title, assetId, mark }: CoverReplacement): Promise<boolean> {
  const hasSameTitle = sql`${videos.meta}->>'title' = ${title}`;
  const hasSameCover = sql`(${videos.assets}->>'thumbnail.jpg')::bigint is not distinct from ${thumbnailId}::bigint`;
  const assets = sql`jsonb_set(coalesce(${videos.assets}, '{}'::jsonb), array['thumbnail.jpg'], to_jsonb(${assetId}::bigint))`;
  const rows = await db()
    .update(videos)
    .set({ assets, meta: markedMeta(mark) })
    .where(and(eq(videos.id, videoId), isStillPending(), hasSameTitle, hasSameCover))
    .returning({ id: videos.id });

  return rows.length > 0;
}
