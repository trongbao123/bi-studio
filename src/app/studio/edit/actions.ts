"use server";

import { studioAiPaused } from "@/lib/ai/studio-pause";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { appSettings, crewJobs, videos } from "@/db/schema";
import { MAX_DRAFT_OPERATIONS } from "@/lib/crew/ai-editing";
import { draftSchema, edlDraftKey, loadManualEditorVideo, type StoredEdlDraft } from "@/lib/crew/edl-draft";
import { MAX_MANUAL_IMAGE_BYTES, manualImageExtension, saveManualImage } from "@/lib/crew/edl-images";
import { canReclaimManualEdit, confirmedTerminalManualRun, legacyManualRunUrl } from "@/lib/crew/manual-edit-lease";
import { applyEdlOperations } from "@/lib/crew/edl-edit";
import { dispatchCommand } from "@/lib/story/videos";

const SIGN_IN_REQUIRED = { error: "Cần đăng nhập để chỉnh bản dựng." };

function draftFailure(error: unknown): { error: string } {
  return { error: error instanceof Error ? error.message : "Không lưu được nháp." };
}

/** Ghi nháp khi ID bản xuất vẫn khớp và không bị job khác giữ. */
export async function saveEdlDraft(videoId: number, draftRequest: unknown, expectedOps?: unknown): Promise<{ ok: true } | { error: string }> {
  if (!(await isStudioAuthorized())) return SIGN_IN_REQUIRED;
  return persistEdlDraft(videoId, draftRequest, expectedOps);
}

async function persistEdlDraft(videoId: number, draftRequest: unknown, expectedOps?: unknown): Promise<{ ok: true } | { error: string }> {
  if (!Number.isSafeInteger(videoId) || videoId <= 0) return { error: "Mã video không hợp lệ." };
  const parsed = draftSchema.safeParse(draftRequest);
  if (!parsed.success || parsed.data.ops.length > MAX_DRAFT_OPERATIONS) return { error: "Nháp dựng không hợp lệ hoặc có quá nhiều thao tác." };
  const draft = parsed.data;
  try {
    const editor = await loadManualEditorVideo(videoId);
    const source = editor?.source;
    if (!source || source.assetId !== draft.sourceAssetId) return { error: "Bản xuất đã đổi. Tải lại Xưởng xuất video để bắt đầu từ bản mới." };
    applyEdlOperations({ ...source, ops: draft.ops });
    await withReservedTransaction(async (tx) => {
      const [current] = await tx.select({
        assets: videos.assets, status: videos.status, uploadStatus: videos.uploadStatus,
      }).from(videos).where(eq(videos.id, videoId)).for("update");
      if (current?.assets["long.mp4"] !== draft.sourceAssetId || current.status === "rendering" || current.uploadStatus === "uploading") {
        throw new Error("Bản xuất đang thay đổi. Hãy mở lại Xưởng xuất video.");
      }
      await assertDraftRevision(tx, videoId, draft.sourceAssetId, expectedOps);
      await writeDraft(tx, videoId, draft);
    });
    revalidatePath(`/studio/edit/${videoId}`);
    return { ok: true };
  } catch (error) {
    return draftFailure(error);
  }
}

async function assertDraftRevision(tx: ReturnType<typeof db>, videoId: number, sourceAssetId: number, expectedOps: unknown) {
  if (expectedOps === undefined) return;
  const expected = draftSchema.safeParse({ sourceAssetId, ops: expectedOps });
  const [stored] = await tx.select({ value: appSettings.value }).from(appSettings)
    .where(eq(appSettings.key, edlDraftKey(videoId)));
  const parsed = draftSchema.safeParse(stored?.value);
  const currentOps = parsed.success && parsed.data.sourceAssetId === sourceAssetId ? parsed.data.ops : [];
  if (!expected.success || JSON.stringify(currentOps) !== JSON.stringify(expected.data.ops)) {
    throw new Error("Nháp đã thay đổi. Hãy mở lại Xưởng xuất video trước khi lưu.");
  }
}

async function writeDraft(tx: ReturnType<typeof db>, videoId: number, draft: StoredEdlDraft) {
  await tx.insert(appSettings).values({ key: edlDraftKey(videoId), value: draft }).onConflictDoUpdate({
    target: appSettings.key, set: { value: draft, updatedAt: new Date() },
  });
}

/** Giữ nguyên danh sách thao tác trong crew job cho workflow, kể cả khi người dùng sửa nháp tiếp. */
export async function queueManualEdlRender(videoId: number, draftRequest: unknown, expectedOps?: unknown): Promise<{ ok: true } | { error: string }> {
  if (!(await isStudioAuthorized())) return SIGN_IN_REQUIRED;
  if (!Number.isSafeInteger(videoId) || videoId <= 0) return { error: "Mã video không hợp lệ." };
  const request = draftSchema.safeParse(draftRequest);
  if (!request.success || request.data.ops.length > MAX_DRAFT_OPERATIONS) return { error: "Nháp dựng không hợp lệ hoặc có quá nhiều thao tác." };
  const draft = request.data;
  try {
    if (await studioAiPaused()) return { error: "AI đang tạm dừng. Nháp vẫn được giữ." };
    const editor = await loadManualEditorVideo(videoId);
    if (!editor?.source?.bundle || editor.source.assetId !== draft.sourceAssetId || editor.youtubeVideoId) {
      return { error: "Bản xuất này chưa có đủ nguồn dựng lại hoặc đã được đăng." };
    }
    if (!draft.ops.length) return { error: "Chưa có thao tác chỉnh sửa để dựng lại." };
    applyEdlOperations({ ...editor.source, ops: draft.ops });
    const oldRun = await confirmedTerminalManualRun(editor.legacy?.runUrl);
    const jobId = await withReservedTransaction(async (tx) => {
      const [video] = await tx.select().from(videos).where(eq(videos.id, videoId)).for("update");
      if (!video || video.assets["long.mp4"] !== draft.sourceAssetId || video.youtubeVideoId ||
        video.uploadStatus === "uploading" || video.meta?.historyFinishPending) {
        throw new Error("Bản xuất đã đổi hoặc đang được xử lý.");
      }
      const [latest] = await tx.select().from(crewJobs)
        .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor"), eq(crewJobs.model, "người")))
        .orderBy(desc(crewJobs.attempt), desc(crewJobs.id)).limit(1);
      let retiredLegacyJob = false;
      if (latest?.status === "queued" || latest?.status === "running") {
        const original = draftSchema.safeParse(latest.output);
        const sameDraft = original.success && JSON.stringify(original.data) === JSON.stringify(draft);
        const reclaim = canReclaimManualEdit({
          lease: video.meta?.manualEditLease, jobId: latest.id, now: Date.now(), videoStatus: video.status,
          videoRunUrl: video.runUrl, jobRunUrl: latest.runUrl,
        });
        const obsolete = original.success && original.data.sourceAssetId !== draft.sourceAssetId;
        const legacy = latest.status === "running" && !video.meta?.manualEditLease &&
          editor.legacy?.jobId === latest.id && oldRun && oldRun === legacyManualRunUrl({
          now: Date.now(), videoStatus: video.status, videoRunUrl: video.runUrl, jobRunUrl: latest.runUrl,
          startedAt: latest.startedAt, updatedAt: video.updatedAt, retiring: obsolete,
        });
        if (sameDraft && (latest.status === "queued" || reclaim || legacy)) return latest.id;
        if (!legacy || !obsolete) throw new Error("Video đang chờ dựng lại. Mở nháp của lượt đó để thử lại.");

        const [retired] = await tx.update(crewJobs).set({
          status: "failed", finishedAt: new Date(), summary: "Bản nguồn đã đổi sau khi workflow cũ kết thúc.",
        }).where(and(eq(crewJobs.id, latest.id), eq(crewJobs.status, "running"), eq(crewJobs.runUrl, oldRun)))
          .returning({ id: crewJobs.id });
        if (!retired) throw new Error("Lượt dựng cũ vừa thay đổi. Vui lòng thử lại.");
        retiredLegacyJob = true;
        if (video.status === "rendering") {
          await tx.update(videos).set({ status: "held", updatedAt: new Date() }).where(eq(videos.id, videoId));
        }
      }
      if ((video.status === "rendering" && !retiredLegacyJob) || video.meta?.manualEditLease) throw new Error("Video đang được dựng.");
      const [lastAttempt] = await tx.select({ attempt: crewJobs.attempt }).from(crewJobs)
        .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor")))
        .orderBy(desc(crewJobs.attempt), desc(crewJobs.id)).limit(1);
      await assertDraftRevision(tx, videoId, draft.sourceAssetId, expectedOps);
      await writeDraft(tx, videoId, draft);
      const [job] = await tx.insert(crewJobs).values({
        videoId, role: "film-editor", status: "queued", model: "người", attempt: (lastAttempt?.attempt ?? 0) + 1,
        summary: "Chờ dựng bản chỉnh tay", output: draft,
      }).returning({ id: crewJobs.id });
      return job.id;
    });
    try {
      if (!(await dispatchCommand(`rerender:${videoId}:${jobId}`))) throw new Error("Chưa cấu hình GitHub Actions để dựng lại.");
    } catch (error) {
      await db().update(crewJobs).set({ status: "failed", finishedAt: new Date(), summary: "Không gọi được workflow dựng lại" })
        .where(and(eq(crewJobs.id, jobId), eq(crewJobs.status, "queued")));
      throw error;
    }
    revalidatePath(`/studio/edit/${videoId}`);
    return { ok: true };
  } catch (error) {
    return draftFailure(error);
  }
}

/** Ảnh chỉ dùng trong đúng bản video lúc tải, tên file do máy chủ cấp. */
export async function uploadManualEdlImage(videoId: number, sourceAssetId: number, form: FormData) {
  if (!(await isStudioAuthorized())) return SIGN_IN_REQUIRED;
  if (!Number.isSafeInteger(videoId) || videoId <= 0 || !(form instanceof FormData)) return { error: "Video hoặc ảnh không hợp lệ." };
  const image = form.get("image");
  if (!(image instanceof File) || image.size <= 0 || image.size > MAX_MANUAL_IMAGE_BYTES) return { error: "Chọn ảnh nhỏ hơn 300 KB." };
  try {
    const editor = await loadManualEditorVideo(videoId);
    if (!editor?.source?.bundle || editor.source.assetId !== sourceAssetId) {
      return { error: "Bản xuất này không nhận ảnh tải lên." };
    }
    const bytes = new Uint8Array(await image.arrayBuffer());
    const extension = manualImageExtension(bytes);
    if (!extension) return { error: "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP." };
    const replacement = { kind: "asset" as const, name: `manual-image-${randomUUID().replaceAll("-", "")}.${extension}` };
    await saveManualImage({ videoId, sourceAssetId, replacement, bytes });
    return { replacement };
  } catch (error) {
    return draftFailure(error);
  }
}
