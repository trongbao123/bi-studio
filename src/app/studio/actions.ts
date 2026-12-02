"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings, videos, type VideoMeta, type VideoQc } from "@/db/schema";
import { normalizeRouteList } from "@/lib/ai/routing";
import { CREW_OVERRIDES_KEY, loadCrewOverrides, normalizeCrewOverrides, pruneOverrideToChanges, setCrewOverridesCache, type CrewOverrides, type DesiredCrewOverride } from "@/lib/crew/overrides";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { QC_CRITERIA, type QcCriterion, type QcIssue } from "@/lib/crew/qc-types";
import { dispatchPublish } from "@/lib/story/videos";

/**
 * Đầu vào `saveCrewOverrideAction`. `role` là `string` (không phải `CrewRoleId`) vì đây là biên server action —
 * giá trị qua JSON từ client, kiểu TypeScript phía gọi không chặn được giá trị sai lúc chạy thật, phải tự kiểm.
 */
export type SaveCrewOverrideInput = { role: string; limit?: number } & DesiredCrewOverride;

/**
 * Lưu ghi đè chuỗi AI / bật-tắt một vai (hồ sơ `/studio/crew/[role]`, spec §10) vào
 * `app_settings["crew_overrides"]`. Chỉ ghi phần THỰC SỰ khác mặc định sổ nhân sự (`pruneOverrideToChanges`) —
 * gửi đúng mặc định không tạo ghi đè. `enabled` chỉ nhận cho vai `optional`; vai khác gửi `enabled` là lỗi
 * input (không phải lỗi hạ tầng) nên trả trước khi vào `attempt`.
 */
export async function saveCrewOverrideAction(override: SaveCrewOverrideInput): Promise<ActionState> {
  if (!isCrewRoleId(override.role)) return { error: `Không có vai "${override.role}" trong sổ nhân sự.` };
  const role = roleById(override.role);
  if (override.enabled !== undefined && !role.optional) return { error: `Vai "${role.title}" không tuỳ chọn — không bật/tắt được.` };
  if (override.limit !== undefined && (role.id !== "video-artist" || !Number.isSafeInteger(override.limit) || override.limit < 0)) {
    return { error: "Giới hạn clip phải là số nguyên không âm và chỉ áp dụng cho Video Artist." };
  }

  return attempt(async () => {
    const current = await loadCrewOverrides(true);
    const normalizedModels = normalizeRouteList(override.models);
    const pruned = pruneOverrideToChanges(role.id, { models: normalizedModels, enabled: override.enabled });

    const merged: CrewOverrides = { ...current };
    const limit = (override.limit ?? current[role.id]?.limit) || undefined;
    if (pruned.models !== undefined || pruned.enabled !== undefined || limit !== undefined) merged[role.id] = { ...pruned, limit };
    else delete merged[role.id];

    const normalizedOverrides = normalizeCrewOverrides(merged);
    await db()
      .insert(appSettings)
      .values({ key: CREW_OVERRIDES_KEY, value: normalizedOverrides })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: normalizedOverrides, updatedAt: new Date() } });
    setCrewOverridesCache(normalizedOverrides);

    revalidatePath(`/studio/crew/${role.id}`);
    revalidatePath("/studio/crew");
    return "Đã lưu.";
  });
}

/** Status Studio cho người xem tay (§8.4) — `approveVideo`/`returnVideo` chỉ nhận video đang ở đây. */
const PENDING_REVIEW_STATUSES = ["awaiting_approval", "held"] as const;

/** `videos.qc` rỗng (video tạo trước Task 9–12, chưa từng chấm) — dùng làm nền khi `approveVideo`/`returnVideo` cần ghi `qc` mà chưa có bản cũ. */
function emptyQc(): VideoQc {
  const byCriterion = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) byCriterion[criterion] = null;
  return { score: null, decision: "held", byCriterion, aiCoverage: 0, rounds: 0, issues: [] };
}

/**
 * Chủ kênh duyệt đăng một video đang `awaiting_approval`/`held` (§8.4): đổi quyết định QC thành `publish`,
 * đặt `ready` + giữ chỗ `uploading` (atomic, giống `retryPublishAction`), rồi chạy đường đăng hiện có
 * (`dispatchPublish` → workflow `publish.yml` → `pipeline/publish.ts` tải release lên YouTube).
 */
export async function approveVideo(videoId: number): Promise<ActionState> {
  return attempt(async () => {
    if (!Number.isSafeInteger(videoId) || videoId < 1) throw new Error("ID video không hợp lệ.");
    const [v] = await db().select({ qc: videos.qc }).from(videos).where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);
    const qc: VideoQc = { ...(v.qc ?? emptyQc()), decision: "publish" };
    const claimed = await db()
      .update(videos)
      .set({ status: "ready", qc, uploadStatus: "uploading", uploadError: null, error: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), inArray(videos.status, PENDING_REVIEW_STATUSES), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, ["none", "failed"])))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không duyệt được: video không ở hàng chờ duyệt/giữ lại, đang đăng, hoặc đã có trên YouTube.");
    const fail = (msg: string) => db().update(videos).set({ uploadStatus: "failed", uploadError: msg }).where(eq(videos.id, videoId));
    try {
      if (!(await dispatchPublish(videoId))) {
        await fail("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel — không gọi được GitHub Actions.");
        throw new Error("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel.");
      }
    } catch (e) {
      await fail(e instanceof Error ? e.message : String(e));
      throw e;
    }
    revalidatePath("/videos", "layout");
    revalidatePath("/studio");
    return "Đã duyệt — đang đăng lên YouTube…";
  });
}

/**
 * Chủ kênh trả lại một video đang `awaiting_approval`/`held` (§8.4) kèm ghi chú: ghi chú thành một lỗi QC
 * `major` (tiêu chí `pacing` — không định vị được giây/shot cụ thể từ ghi chú tay, chỉ Film Editor mới suy
 * được), đưa video về `queued` kèm `meta.qcReturn` để lượt render tới (`revise:<id>`, `pipeline/render.ts`)
 * đọc lại và nhắc QC AI chú ý đúng chỗ bị trả.
 */
export async function returnVideo(videoId: number, note: string): Promise<ActionState> {
  return attempt(async () => {
    if (!Number.isSafeInteger(videoId) || videoId < 1) throw new Error("ID video không hợp lệ.");
    const trimmed = typeof note === "string" ? note.trim() : "";
    if (!trimmed) throw new Error("Cần ghi chú lý do trả lại.");
    const [v] = await db().select({ qc: videos.qc, meta: videos.meta }).from(videos).where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);
    // Video đang awaiting_approval/held ĐÃ render xong một lần (meta do vai SEO ghi) — thiếu `meta` là dữ liệu
    // hỏng (chưa từng dựng xong mà sao có status chờ duyệt), báo rõ thay vì ghi `qcReturn` đè lên object rỗng.
    if (!v.meta) throw new Error(`Video #${videoId} chưa có meta — dữ liệu không hợp lệ cho trạng thái hiện tại.`);
    const issue: QcIssue = { at: 0, until: 0, criterion: "pacing", severity: "major", note: trimmed, suggestion: trimmed };
    const base = v.qc ?? emptyQc();
    const qc: VideoQc = { ...base, issues: [...base.issues, issue] };
    const meta: VideoMeta = { ...v.meta, qcReturn: { note: trimmed } };
    const claimed = await db()
      .update(videos)
      .set({ status: "queued", qc, meta, error: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), inArray(videos.status, PENDING_REVIEW_STATUSES)))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không trả lại được: video không ở hàng chờ duyệt/giữ lại.");
    revalidatePath("/videos", "layout");
    revalidatePath("/studio");
    return "Đã trả lại — vòng sửa tiếp theo sẽ chạy lại với ghi chú này.";
  });
}
