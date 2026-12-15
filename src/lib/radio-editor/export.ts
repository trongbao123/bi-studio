import { RADIO_EXPORT_CONTRACT } from "./constants/export.constant";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { radioEditRestriction, radioDraftRestriction } from "./publication";
import { logRadioEditorError } from "./storage-error";
import { or, and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { crewJobs, videos } from "@/db/schema";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { dispatchCommand } from "@/lib/story/videos";
import { changedRadioSegments } from "./export-plan";
import { RadioEditConflict } from "./storage-error";
import { readRadioHistory } from "./storage";
import { resolveRadioChanges, type RadioEditEntry } from "./storage-types";
import type { RadioEditorModel } from "./types";

/** Nhận diện công việc của editor trong sổ job dùng chung của runner. */
export const RADIO_EXPORT_WORKER = "studio-radio-editor";

/** Workflow render có timeout 355 phút. */
const EXPORT_TIMEOUT_MS = 6 * 60 * 60 * 1000;

/** Runner chưa nhận việc trong thời gian chờ dispatch. */
const QUEUE_TIMEOUT_MS = 20 * 60 * 1000;

/** Điều kiện trạng thái nằm trong UPDATE để job vừa được runner nhận giữ lease mới. */
async function expireRadioExports(videoId: number, connection = db()) {
  const now = new Date();
  const queued = and(eq(crewJobs.status, RadioJobStatus.Queued), lt(crewJobs.startedAt, new Date(now.getTime() - QUEUE_TIMEOUT_MS)));
  const running = and(eq(crewJobs.status, RadioJobStatus.Running), lt(crewJobs.startedAt, new Date(now.getTime() - EXPORT_TIMEOUT_MS)));
  await connection.update(crewJobs).set({ status: RadioJobStatus.Failed, finishedAt: now, summary: "Lượt xuất đã quá hạn. Có thể xếp hàng lại." })
    .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.model, RADIO_EXPORT_WORKER), or(queued, running)));
}

/** Đóng băng dữ liệu lúc xếp hàng để runner không lấy nhầm bản sửa sau đó. */
export interface RadioExportSnapshot {
  /** Giọng thực tế đã chọn khi phân vai; bản cũ chỉ có nội dung truyện để nhận diện. */
  narratorVoice?: string;
  /** Timeline của bản gốc dùng để phục hồi một thay đổi đã xuất. */
  source: RadioEditorModel;
  /** Asset gốc vẫn tồn tại trên Release khi thay con trỏ long.mp4. */
  assets: Record<string, number>;
  /** ID các ảnh chọn trong thư viện đã khoá tại thời điểm bấm xuất. */
  portraits: Record<string, number>;
  /** Con trỏ long.mp4 phải khớp trước khi chuyển sang bản mới. */
  currentAssetId: number | null;
  /** Thứ tự lần sửa cuối trong snapshot. */
  revision: number;
  /** Những đoạn cần thay trong bản xuất hiện tại. */
  segments: number[];
  /** Các chỉnh sửa đang có hiệu lực trên bản gốc. */
  edits: RadioEditEntry[];
  /** Được điền khi runner hoàn thành. */
  outputAssetId?: number;
}

/** Mỗi video có thể có nhiều generation; dùng ID file mới đối chiếu đúng nguồn. */
export async function readRadioExportBaseline(videoId: number, currentAssetId: number) {
  const [job] = await db().select({ output: crewJobs.output }).from(crewJobs)
    .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.model, RADIO_EXPORT_WORKER), eq(crewJobs.status, RadioJobStatus.Done),
      sql`${crewJobs.output}->>'outputAssetId' = ${String(currentAssetId)}`)).orderBy(desc(crewJobs.id)).limit(1);
  if (!job) {
    return null;
  }

  const { source, assets, revision, narratorVoice } = job.output as RadioExportSnapshot;

  return { source, assets, revision, narratorVoice };
}

/** Chỉ tải metadata theo dõi, tránh chuyển toàn bộ bản nháp vào header trang. */
export async function readRadioExportStatus(videoId: number) {
  await expireRadioExports(videoId);
  const [job] = await db().select({ status: crewJobs.status, revision: crewJobs.attempt,
    startedAt: crewJobs.startedAt, finishedAt: crewJobs.finishedAt, summary: crewJobs.summary }).from(crewJobs)
    .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.model, RADIO_EXPORT_WORKER))).orderBy(desc(crewJobs.id)).limit(1);
  if (!job) {
    return null;
  }

  const updatedAt = (job.finishedAt ?? job.startedAt)?.toISOString() ?? "";

  const status = Object.values(RadioJobStatus).find(value => value === job.status);
  if (!status) return null;

  return { status, revision: job.revision, updatedAt, summary: job.summary };
}

/** Tham chiếu snapshot đã xem trong Studio. */
export interface QueueRadioExportInput {
  /** Video sở hữu bản dựng. */
  videoId: number;
  /** Revision đã xem tại Studio. */
  revision: number;
}

/** Khoá cùng dòng với thao tác sửa/undo trước khi ghi snapshot bất biến. */
export async function enqueueRadioExport({ videoId, revision }: QueueRadioExportInput) {
  const { loadRadioEditorSource } = await import("./read");
  const source = await loadRadioEditorSource(videoId);
  if (!source || !source.segments.length) throw new RadioEditConflict("Video chưa có timeline gắn với bản xuất để dựng lại.");

  const sourceRestriction = radioDraftRestriction(source);
  if (sourceRestriction) throw new RadioEditConflict(sourceRestriction);

  const currentAssetId = source.currentAssetId;
  const baseline = currentAssetId ? await readRadioExportBaseline(videoId, currentAssetId) : null;
  const jobId = await withReservedTransaction(async connection => {
    const [video] = await connection.select().from(videos).where(eq(videos.id, videoId)).for("update");
    const sourceChanged = (video?.assets["long.mp4"] ?? null) !== currentAssetId;
    const invalidSource = !video || video.visualFormat !== VisualFormat.RADIO || sourceChanged;
    if (invalidSource) {
      throw new RadioEditConflict("Nguồn RADIO đã đổi.");
    }

    const restriction = radioEditRestriction(video);
    if (restriction) throw new RadioEditConflict(restriction);

    const history = await readRadioHistory(videoId, connection);
    if (history.revision !== revision) {
      throw new RadioEditConflict("Bản nháp đã đổi, hãy tải lại.");
    }

    await expireRadioExports(videoId, connection);
    const [active] = await connection.select({ id: crewJobs.id }).from(crewJobs)
      .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.model, RADIO_EXPORT_WORKER), inArray(crewJobs.status, [RadioJobStatus.Queued, RadioJobStatus.Running]))).limit(1);
    if (active) {
      throw new RadioEditConflict("Đã có lượt xuất đang chờ hoặc đang dựng.");
    }

    const entries = history.entries.filter(entry => entry.sourceAssetId === source.sourceAssetId);
    const afterRevision = baseline?.revision ?? 0;
    const segments = changedRadioSegments({ entries, afterRevision, source });
    if (!segments.length) {
      throw new RadioEditConflict("Chưa có đoạn thay đổi để xuất.");
    }

    const media = video.meta?.radioTimeline?.media;
    const sourceAssets = media && currentAssetId ? { ...media, "long.mp4": currentAssetId } : video.assets;
    const assetEntries = Object.entries(video.assets);
    const portraitEntries = assetEntries.filter(([file]) => /^radio-narrator-[\w-]+\.png$/u.test(file));
    const portraits = Object.fromEntries(portraitEntries);
    const narratorVoice = baseline?.narratorVoice ?? video.meta?.radioTimeline?.narratorVoice;
    const snapshot: RadioExportSnapshot = { source, narratorVoice, portraits, assets: baseline?.assets ?? sourceAssets,
      currentAssetId, revision, segments, edits: resolveRadioChanges(entries) };
    const [job] = await connection.insert(crewJobs).values({ videoId, role: RADIO_EXPORT_CONTRACT.role, model: RADIO_EXPORT_WORKER,
      status: RadioJobStatus.Queued, attempt: revision, startedAt: new Date(), output: snapshot }).returning({ id: crewJobs.id });

    const heldStatus = video.status === RADIO_EXPORT_CONTRACT.held ? video.status : "awaiting_approval";
    await connection.update(videos).set({
      status: heldStatus,
      meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || ${JSON.stringify({ editorApprovalAssetId: currentAssetId })}::jsonb`,
      updatedAt: new Date(),
    }).where(eq(videos.id, videoId));

    return job.id;
  });

  try {
    const accepted = await dispatchCommand(`radioedit:${jobId}`);
    if (!accepted) {
      throw new RadioEditConflict("Thiếu cấu hình runner.");
    }

  } catch (error) {
    logRadioEditorError("dispatch export", error, jobId);
    await db().update(crewJobs).set({ status: RadioJobStatus.Failed, finishedAt: new Date(), summary: "Runner chưa xác nhận yêu cầu." })
      .where(and(eq(crewJobs.id, jobId), eq(crewJobs.status, RadioJobStatus.Queued)));
    throw new RadioEditConflict("Chưa gửi được yêu cầu xuất đến runner.");
  }

  return jobId;
}
