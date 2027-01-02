import { requiresEditorApproval } from "@/lib/radio-editor/publication";
import { elderManualPublication } from "@/lib/story/life-elder-publication";
// Các job có thể dừng nhiều lượt vì ngân sách phút. Chỉ chốt lịch YouTube khi các video trước đã dựng xong.
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { chapters, series, videos } from "@/db/schema";
import { lockRenderCapacity, planRenderPublishSlots } from "./render-dispatch";
import { readChannelCalendar } from "./schedule";
import { metaWithoutKeysSql } from "./video-meta";

/** Only a completed export can reserve a scheduled upload. */
const READY_VIDEO_STATUS = "ready";
/** Default upload state before reservation. */
const UNRESERVED_UPLOAD_STATUS = "none";
/** Retained release asset reviewed for long-form publication. */
const LONG_VIDEO_ASSET = "long.mp4";

type OrderedPublication = { id: number; status: string; publishAt: Date | null };

/** Không cho auto-upload vượt video trước còn có thể phải dựng tiếp qua nhiều ngày. */
export function finishedRenderPrefix<Row extends OrderedPublication>(rows: readonly Row[]): Row[] {
  const index = rows.findIndex(row => row.status === "queued" || row.status === "rendering");
  return index < 0 ? [...rows] : rows.slice(0, index);
}

type PublishLocal = { id: number; upload: () => Promise<void> };

/** Chốt lịch liên tiếp, chỉ nhận một upload để các video sau vẫn có thể được daily nhặt lại. */
async function reserveNextOrderedUpload(channel: string): Promise<number | null> {
  return withReservedTransaction(async tx => {
    await lockRenderCapacity(tx);
    const rows = await tx.select({ id: videos.id, status: videos.status, publishAt: videos.publishAt,
      meta: videos.meta, manualPublication: elderManualPublication, uploadStatus: videos.uploadStatus, assets: videos.assets, autoPublish: series.autoPublish,
    }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(eq(series.channel, channel), isNull(videos.youtubeVideoId), sql`${videos.meta} ? 'renderQueuePublishAt'`,
        sql`(${videos.status} in ('queued', 'rendering') or ${videos.meta}->>'renderPublicationPending' = 'true')`))
      .orderBy(videos.publishAt, videos.id).for("update", { of: videos });
    const prefix = finishedRenderPrefix(rows);
    if (!prefix.length) return null;
    const now = new Date();
    const calendar = await readChannelCalendar({ channel, now, connection: tx });
    const pending = new Set(rows.map(row => row.id));
    const other = calendar.taken.filter(row => !pending.has(row.id));
    const taken = other.map(row => row.at!);
    const reservedThrough = other.reduce((last, row) =>
      row.at && row.meta?.renderQueuePublishAt === row.at.toISOString() ? Math.max(last, row.at.getTime()) : last, 0);
    const slots = planRenderPublishSlots({ ...calendar, queue: prefix, taken, now, reservedThrough });
    for (const row of prefix) {
      const publishAt = slots.get(row.id)!;
      const assetId = row.meta?.renderAutoPublishAsset;
      const { manualPublication, meta } = row;
      const ownerMarks = [manualPublication, meta?.slimRewriting, meta?.elderRewriteState, meta?.metadataIssues?.length, meta?.trueLife];
      const requiresOwnerPublication = ownerMarks.some(Boolean) || requiresEditorApproval(row);
      const readyForUpload = row.status === READY_VIDEO_STATUS && !requiresOwnerPublication;
      const upload = readyForUpload && row.autoPublish && row.uploadStatus === UNRESERVED_UPLOAD_STATUS && assetId && assetId === row.assets[LONG_VIDEO_ASSET];
      await tx.update(videos).set({
        publishAt, meta: sql`${metaWithoutKeysSql(["renderPublicationPending", "renderAutoPublishAsset"])} || ${JSON.stringify({ renderQueuePublishAt: publishAt.toISOString() })}::jsonb`,
        ...(upload ? { uploadStatus: "uploading", uploadError: null } as const : {}),
      }).where(eq(videos.id, row.id));
      if (upload) return row.id;
    }
    return null;
  });
}

/** Mỗi lần nhận đúng một bản xuất đã được QC duyệt. Lỗi upload từ Release tự chuyển sang failed. */
export async function settleRenderPublications(channel: string, local?: PublishLocal) {
  for (let id = await reserveNextOrderedUpload(channel); id !== null; id = await reserveNextOrderedUpload(channel)) {
    if (local?.id === id) await local.upload();
    else await (await import("./publish")).publishFromRelease(id);
  }
}

/** Daily tiếp tục lịch đang chờ nếu runner cũ dừng trước khi chốt lịch. */
export async function settlePendingRenderChannels() {
  const channels = await db().selectDistinct({ channel: series.channel }).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(sql`${videos.meta}->>'renderPublicationPending' = 'true'`);
  for (const row of channels) await settleRenderPublications(row.channel);
}
