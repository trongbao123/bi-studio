"use server";

import { requiresEditorApproval } from "@/lib/radio-editor/publication";
import { canOwnerOverride, OWNER_OVERRIDE_BLOCKED, passesPublicationReview } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { and, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type VideoQc } from "@/db/schema";
import { CREW_OVERRIDES_KEY, normalizeCrewOverrides, pruneOverrideToChanges, setCrewOverridesCache, type CrewOverrideEntry, type DesiredCrewOverride } from "@/lib/crew/overrides";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { QC_CRITERIA, type QcCriterion, type QcIssue } from "@/lib/crew/qc-types";
import { isHistoryStory } from "@/lib/story/history";
import { dispatchPublish } from "@/lib/story/videos";
import { MAX_RETURN_NOTE_CHARS } from "@/lib/storyboard/constants/storyboard.constant";

/**
 * Đầu vào `saveCrewOverrideAction`. `role` là `string` (không phải `CrewRoleId`) vì đây là biên server action —
 * giá trị qua JSON từ client, kiểu TypeScript phía gọi không chặn được giá trị sai lúc chạy thật, phải tự kiểm.
 */
export type SaveCrewOverrideInput = { role: string; limit?: number } & DesiredCrewOverride;

/**
 * Lưu ghi đè bật-tắt / trần clip của một vai (hồ sơ `/studio/crew/[role]`, spec §10) vào
 * `app_settings["crew_overrides"]`. Chuỗi AI không còn lưu ở đây (xem `saveJobRoutesAction`). Chỉ ghi phần THỰC SỰ
 * khác mặc định sổ nhân sự (`pruneOverrideToChanges`) — gửi đúng mặc định không tạo ghi đè. `enabled` chỉ nhận cho vai `optional`; vai khác gửi `enabled` là lỗi
 * input (không phải lỗi hạ tầng) nên trả trước khi vào `attempt`.
 */
export async function saveCrewOverrideAction(override: SaveCrewOverrideInput): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  if (!isCrewRoleId(override.role)) return { error: `Không có vai "${override.role}" trong sổ nhân sự.` };
  const role = roleById(override.role);
  if (override.enabled !== undefined && !role.optional) return { error: `Vai "${role.title}" không tuỳ chọn — không bật/tắt được.` };
  if (override.enabled !== undefined && typeof override.enabled !== "boolean") return { error: "Trạng thái không hợp lệ." };
  if (override.limit !== undefined && (role.id !== "video-artist" || !Number.isSafeInteger(override.limit) || override.limit < 0)) {
    return { error: "Giới hạn clip phải là số nguyên không âm và chỉ áp dụng cho Video Artist." };
  }

  return attempt(async () => {
    const pruned = pruneOverrideToChanges(role.id, { enabled: override.enabled });
    const patch: CrewOverrideEntry = { ...pruned, limit: override.limit || undefined };
    const removedFields: (keyof CrewOverrideEntry)[] = [];
    if (override.enabled !== undefined && patch.enabled === undefined) removedFields.push("enabled");
    if (override.limit === 0) removedFields.push("limit");

    const settings = sql`case when jsonb_typeof(${appSettings.value}) = 'object' then ${appSettings.value} else '{}'::jsonb end`;
    const priorRole = sql`coalesce((${settings})->${role.id}, '{}'::jsonb)`;
    const nextRole = sql`((${priorRole} - array[${sql.join(removedFields.map((field) => sql`${field}`), sql`, `)}]::text[]) || ${JSON.stringify(patch)}::jsonb)`;
    const nextSettings = sql`case when ${nextRole} = '{}'::jsonb then (${settings}) - ${role.id}
      else jsonb_set((${settings}), array[${role.id}]::text[], ${nextRole}, true) end`;
    const [saved] = await db().insert(appSettings)
      .values({ key: CREW_OVERRIDES_KEY, value: normalizeCrewOverrides({ [role.id]: patch }) })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: nextSettings, updatedAt: new Date() } })
      .returning({ value: appSettings.value });
    const normalizedOverrides = normalizeCrewOverrides(saved?.value);
    setCrewOverridesCache(normalizedOverrides);

    revalidatePath(`/studio/crew/${role.id}`);
    revalidatePath("/studio/crew");
    return "Đã lưu.";
  });
}

/** Status Studio cho người xem tay (§8.4) — `approveVideo`/`returnVideo` chỉ nhận video đang ở đây. */
function reviewableVideo() {
  return or(
    inArray(videos.status, ["awaiting_approval", "held"]),
    and(eq(videos.status, "failed"), like(videos.error, "QC: approval%")),
  );
}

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
export async function approveVideo(videoId: number, reviewedAssetId: number | null): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };

  return attempt(async () => {
    if (!Number.isSafeInteger(videoId) || videoId < 1) throw new Error("ID video không hợp lệ.");

    const [v] = await db().select({ qc: videos.qc, meta: videos.meta, assets: videos.assets, genre: series.genre })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);
    if (!reviewedAssetId || !Number.isSafeInteger(reviewedAssetId) || v.assets["long.mp4"] !== reviewedAssetId) {
      throw new Error("Bản xuất đã đổi. Hãy mở lại video trước khi duyệt.");
    }
    if (!v.meta?.title || !v.meta.description || !v.assets["long.mp4"]) {
      throw new Error("Video chưa có đủ tệp dựng hoặc tiêu đề/mô tả để đăng.");
    }
    const credits = v.meta.historyCredits;
    const hasHistoryCredits = credits && (credits.images.length > 0 || credits.musicFiles.length > 0);
    if (isHistoryStory(v) && (!hasHistoryCredits || !v.assets["thumbnail.jpg"] || v.meta.historyFinishPending)) {
      throw new Error("Video lịch sử chưa hoàn tất ghi công hoặc ảnh bìa. Trả lại để dựng và hoàn tất.");
    }

    const passesQc = passesPublicationReview({ qc: v.qc, assetId: reviewedAssetId, passScore: (await loadQcThresholds()).pass, humanApproval: true });
    const isOwnerOverride = !passesQc && canOwnerOverride({ qc: v.qc, assetId: reviewedAssetId });
    const isApprovable = Boolean(v.qc) && (passesQc || isOwnerOverride);
    if (!v.qc || !isApprovable) throw new Error(OWNER_OVERRIDE_BLOCKED);

    const qc: VideoQc = isOwnerOverride ? { ...v.qc, decision: "publish", ownerOverride: true } : { ...v.qc, decision: "publish" };
    const readyForUpload = "ready" as const;
    const approval = requiresEditorApproval(v) ? {
      meta: sql`(${videos.meta} - 'editorApprovalAssetId') || ${JSON.stringify({ editorApprovedAssetId: reviewedAssetId })}::jsonb`,
    } : {};
    const claimed = await db()
      .update(videos)
      .set({ ...approval, status: readyForUpload, qc, uploadStatus: "uploading", uploadError: null, error: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), eq(videos.qc, v.qc), sql`${videos.assets}->>'long.mp4' = ${String(reviewedAssetId)}`, reviewableVideo(), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, ["none", "failed"])))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không duyệt được: video không ở hàng chờ duyệt/giữ lại, đang đăng, hoặc đã có trên YouTube.");
    const fail = (message: string) => db().update(videos)
      .set({ uploadStatus: "failed", uploadError: message.slice(0, 1000) })
      .where(and(eq(videos.id, videoId), eq(videos.status, "ready"), eq(videos.uploadStatus, "uploading"), isNull(videos.youtubeVideoId)));
    try {
      if (!(await dispatchPublish(videoId))) {
        throw new Error("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel.");
      }
    } catch (e) {
      await fail(e instanceof Error ? e.message : String(e));
      throw e;
    }
    revalidatePath("/videos", "layout");
    revalidatePath("/studio");
    revalidatePath("/studio/inbox");
    return "Đã duyệt — đang đăng lên YouTube…";
  });
}

/**
 * Chủ kênh trả lại một video đang `awaiting_approval`/`held` (§8.4) kèm ghi chú: ghi chú thành một lỗi QC
 * `major` (tiêu chí `pacing` — không định vị được giây/shot cụ thể từ ghi chú tay, chỉ Film Editor mới suy
 * được), đưa video về `queued` kèm `meta.qcReturn` để lượt render tới (`revise:<id>`, `pipeline/render.ts`)
 * đọc lại và nhắc QC AI chú ý đúng chỗ bị trả.
 */
export async function returnVideo(videoId: number, note: string, reviewedAssetId: number | null): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  return attempt(async () => {
    if (!Number.isSafeInteger(videoId) || videoId < 1) throw new Error("ID video không hợp lệ.");
    const trimmed = typeof note === "string" ? note.trim() : "";
    if (!trimmed) throw new Error("Cần ghi chú lý do trả lại.");
    if (trimmed.length > MAX_RETURN_NOTE_CHARS) throw new Error(`Ghi chú tối đa ${MAX_RETURN_NOTE_CHARS} ký tự.`);
    const [v] = await db().select({ qc: videos.qc, assets: videos.assets, meta: videos.meta }).from(videos).where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);
    const sourceAssetId = v.assets?.["long.mp4"];
    if ((sourceAssetId ?? null) !== reviewedAssetId) throw new Error("Bản xuất đã đổi. Hãy mở lại video trước khi trả lại.");
    const issue: QcIssue = { at: 0, until: 0, criterion: "pacing", severity: "major", note: trimmed, suggestion: trimmed };
    const isCompilation = Boolean(v.meta?.compilation);
    const base = v.qc ?? emptyQc();
    const qc: VideoQc = { ...base, issues: [...base.issues, issue] };
    const meta = sql`coalesce(${videos.meta}, '{}'::jsonb) || ${JSON.stringify({ qcReturn: { note: trimmed, sourceAssetId } })}::jsonb`;
    const claimed = await db()
      .update(videos)
      .set({ status: isCompilation ? "held" : "queued", qc, meta, error: isCompilation ? `Bản gộp cần sửa chương nguồn rồi ghép lại. ${trimmed}` : null, uploadStatus: "none", uploadError: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), reviewableVideo(), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, ["none", "failed"]),
        sql`${videos.assets}->>'long.mp4' is not distinct from ${sourceAssetId === undefined ? null : String(sourceAssetId)}::text`))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không trả lại được: video không ở hàng chờ duyệt/giữ lại.");
    revalidatePath("/videos", "layout");
    revalidatePath("/studio");
    revalidatePath("/studio/inbox");
    return isCompilation ? "Đã giữ bản gộp và ghi lý do để khâu sản xuất sửa các chương nguồn." : "Đã trả lại — vòng sửa tiếp theo sẽ chạy lại với ghi chú này.";
  });
}
