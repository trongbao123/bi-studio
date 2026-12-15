"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { radioClips } from "@/db/schema";
import { dispatchUrl } from "@/lib/cron-auth";
import { RadioImportStatus } from "@/lib/radio-library-types";
import { queryRadioPixabay } from "@/lib/radio-pixabay";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { RadioScene } from "../../../../pipeline/enums/RadioScene.enum";

/** Đường dẫn làm mới sau khi ghi thư viện. */
const ASSETS_PATH = "/studio/assets";

/** Hạn độ dài truy vấn theo API Pixabay. */
const MAX_QUERY_LENGTH = 100;
/** Giới hạn thời gian chờ GitHub xác nhận dispatch. */
const DISPATCH_TIMEOUT_MS = 20_000;

/** Mỗi action có thể được gọi trực tiếp qua HTTP. */
async function requireStudioOwner() {
  if (!await isStudioAuthorized()) {
    throw new Error("Cần đăng nhập Studio.");
  }
}

/** Tìm các clip đủ kích thước để chuẩn hóa trên runner. */
export async function searchPixabay(query: string) {
  await requireStudioOwner();
  const search = z.string().trim().min(1).max(MAX_QUERY_LENGTH).parse(query);

  return queryRadioPixabay({ q: search });
}

/** Bỏ hoặc khôi phục clip theo đúng ý định, kể cả khi gửi lại cùng yêu cầu. */
export async function setRadioClipDisabled(id: number, disabled: boolean) {
  await requireStudioOwner();
  const clipId = z.int().positive().parse(id);
  const flag = z.boolean().parse(disabled);
  await db().update(radioClips).set({ disabled: flag }).where(eq(radioClips.id, clipId));
  revalidatePath(ASSETS_PATH);
}

/** Đổi bối cảnh quản lý, giữ liên kết video theo ID. */
export async function changeRadioClipScene(id: number, scene: RadioScene) {
  await requireStudioOwner();
  const clipId = z.int().positive().parse(id);
  const selectedScene = z.enum(RadioScene).parse(scene);
  await db().update(radioClips).set({ scene: selectedScene }).where(eq(radioClips.id, clipId));
  revalidatePath(ASSETS_PATH);
}

/** Dispatch chỉ mang ID. Runner đọc bối cảnh từ bản ghi đang chờ trong DB. */
async function dispatchRadioImport(id: number) {
  const endpoint = dispatchUrl(process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO, "radio-clip-import.yml");
  const token = process.env.GH_TOKEN;
  if (!endpoint || !token) {
    throw new Error("Chưa cấu hình GitHub Actions.");
  }

  const response = await fetch(endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs: { clip_id: String(id) } }),
  });
  if (!response.ok) {
    throw new Error("GitHub Actions chưa nhận yêu cầu nhập clip.");
  }
}

/** Chỉ lượt chèn mới hoặc thử lại bản ghi lỗi mới được cấp quyền dispatch. */
export async function addRadioClip(id: number, scene: RadioScene) {
  await requireStudioOwner();
  const clipId = z.int().positive().parse(id);
  const selectedScene = z.enum(RadioScene).parse(scene);
  const matches = await queryRadioPixabay({ id: String(clipId) });
  const clip = matches.find(hit => hit.id === clipId);
  if (!clip) {
    throw new Error("Clip không còn đủ điều kiện nhập.");
  }

  const pending = { scene: selectedScene, status: RadioImportStatus.Pending, seconds: clip.seconds, posterUrl: clip.posterUrl, previewUrl: clip.previewUrl };
  const claimed = await db().insert(radioClips).values({ ...pending, id: clipId }).onConflictDoUpdate({
    target: radioClips.id, set: pending, setWhere: eq(radioClips.status, RadioImportStatus.Failed),
  }).returning({ id: radioClips.id });
  if (claimed.length) {
    try {
      await dispatchRadioImport(clipId);
    } catch {
      await db().update(radioClips).set({ status: RadioImportStatus.Failed })
        .where(and(eq(radioClips.id, clipId), eq(radioClips.status, RadioImportStatus.Pending)));
      revalidatePath(ASSETS_PATH);
      throw new Error("Chưa thể xếp hàng nhập clip. Hãy thử lại.");
    }
  }
  revalidatePath(ASSETS_PATH);

  return claimed.length > 0;
}

/** Gửi lại job bị gián đoạn trước khi runner kịp ghi trạng thái kết thúc. */
export async function retryPendingRadioImport(id: number) {
  await requireStudioOwner();
  const clipId = z.int().positive().parse(id);
  const [pending] = await db().select({ id: radioClips.id }).from(radioClips)
    .where(and(eq(radioClips.id, clipId), eq(radioClips.status, RadioImportStatus.Pending)));
  if (pending) {
    await dispatchRadioImport(clipId);
  }
  revalidatePath(ASSETS_PATH);
}
