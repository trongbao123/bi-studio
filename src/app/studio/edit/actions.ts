"use server";

import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { retryPublishAction } from "@/app/actions";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { appSettings, crewJobs, videos } from "@/db/schema";
import { isAuthorized } from "@/lib/auth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { draftSchema, edlDraftKey, loadManualEditorVideo } from "@/lib/crew/edl-draft";
import { MAX_MANUAL_IMAGE_BYTES, manualImageExtension, saveManualImage } from "@/lib/crew/edl-images";
import { applyEdlOperations } from "@/lib/crew/edl-edit";
import { dispatchCommand } from "@/lib/story/videos";

const MAX_DRAFT_OPERATIONS = 200;
const SIGN_IN_REQUIRED = { error: "Cần đăng nhập để chỉnh bản dựng." };

async function isManualEditorAuthorized() {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const { ADMIN_PASSWORD: password, ADMIN_USER: user } = process.env;
  return (await verifySession(cookieStore.get(SESSION_COOKIE)?.value, password, user)) ||
    isAuthorized(requestHeaders.get("authorization"), password, user);
}

function draftFailure(error: unknown): { error: string } {
  return { error: error instanceof Error ? error.message : "Không lưu được nháp." };
}

/** Ghi nháp khi ID bản xuất vẫn khớp và không bị job khác giữ. */
export async function saveEdlDraft(videoId: number, draftRequest: unknown): Promise<{ ok: true } | { error: string }> {
  if (!(await isManualEditorAuthorized())) return SIGN_IN_REQUIRED;
  return persistEdlDraft(videoId, draftRequest);
}

async function persistEdlDraft(videoId: number, draftRequest: unknown): Promise<{ ok: true } | { error: string }> {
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
      await tx.insert(appSettings).values({ key: edlDraftKey(videoId), value: draft }).onConflictDoUpdate({
        target: appSettings.key,
        set: { value: draft, updatedAt: new Date() },
      });
    });
    revalidatePath(`/studio/edit/${videoId}`);
    return { ok: true };
  } catch (error) {
    return draftFailure(error);
  }
}

/** Giữ nguyên danh sách thao tác trong crew job cho workflow, kể cả khi người dùng sửa nháp tiếp. */
export async function queueManualEdlRender(videoId: number, draftRequest: unknown): Promise<{ ok: true } | { error: string }> {
  if (!(await isManualEditorAuthorized())) return SIGN_IN_REQUIRED;
  const saved = await persistEdlDraft(videoId, draftRequest);
  if ("error" in saved) return saved;
  const parsed = draftSchema.parse(draftRequest);
  try {
    const editor = await loadManualEditorVideo(videoId);
    if (!editor?.source?.bundle || editor.source.assetId !== parsed.sourceAssetId || editor.youtubeVideoId) {
      return { error: "Bản xuất này chưa có đủ nguồn dựng lại hoặc đã được đăng." };
    }
    if (!parsed.ops.length) return { error: "Chưa có thao tác chỉnh sửa để dựng lại." };
    const jobId = await withReservedTransaction(async (tx) => {
      const [video] = await tx.select().from(videos).where(eq(videos.id, videoId)).for("update");
      if (!video || video.assets["long.mp4"] !== parsed.sourceAssetId || video.youtubeVideoId ||
        video.status === "rendering" || video.uploadStatus === "uploading") {
        throw new Error("Bản xuất đã đổi hoặc đang được xử lý.");
      }
      const [latest] = await tx.select({ attempt: crewJobs.attempt, status: crewJobs.status }).from(crewJobs)
        .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor")))
        .orderBy(desc(crewJobs.attempt), desc(crewJobs.id)).limit(1);
      if (latest?.status === "queued" || latest?.status === "running") throw new Error("Video đang chờ dựng lại.");
      const [job] = await tx.insert(crewJobs).values({
        videoId, role: "film-editor", status: "queued", model: "người", attempt: (latest?.attempt ?? 0) + 1,
        summary: "Chờ dựng bản chỉnh tay", output: parsed,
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
  if (!(await isManualEditorAuthorized())) return SIGN_IN_REQUIRED;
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


/** Chỉ gọi đường đăng đã kiểm QC và giữ chỗ sau khi xác thực người chỉnh bản dựng. */
export async function publishManualEdl(videoId: number) {
  if (!(await isManualEditorAuthorized())) return SIGN_IN_REQUIRED;
  return retryPublishAction(videoId);
}
