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
import { isDetectiveStory } from "@/lib/detective/detective-story";
import { assertCommonWriting, isFootballStory } from "@/lib/football/football-story";
import { FOOTBALL_DROP_REFUSED_MESSAGE, FOOTBALL_DROPPED_DONE_MESSAGE, FOOTBALL_DROPPED_PREFIX } from "@/lib/football/constants/publication.constant";
import { assertPublishable } from "@/../pipeline/football-publication";
import { YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_RESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import { videoOwnerColumns } from "@/lib/video-owner-columns";
import { dispatchPublish } from "@/lib/story/videos";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { composeReturnNote, returnNoteTooLong } from "@/lib/storyboard/return-notes";
import { MAX_RETURN_NOTE_CHARS } from "@/lib/storyboard/constants/storyboard.constant";

/**
 * Đầu vào `saveCrewOverrideAction`. `role` là `string` (không phải `CrewRoleId`) vì đây là biên server action —
 * giá trị qua JSON từ client, kiểu TypeScript phía gọi không chặn được giá trị sai lúc chạy thật, phải tự kiểm.
 */
export type SaveCrewOverrideInput = { role: string; limit?: number } & DesiredCrewOverride;

/**
 * Lưu ghi đè bật-tắt / trần clip của một vai (hồ sơ `/studio/ai/team/[role]`, spec §10) vào
 * `app_settings["crew_overrides"]`. Chuỗi AI không còn lưu ở đây (xem `saveJobRoutesAction`). Chỉ ghi phần THỰC SỰ
 * khác mặc định sổ nhân sự (`pruneOverrideToChanges`) — gửi đúng mặc định không tạo ghi đè. `enabled` chỉ nhận cho vai `optional`; vai khác gửi `enabled` là lỗi
 * input (không phải lỗi hạ tầng) nên trả trước khi vào `attempt`.
 * @param override - vai và phần ghi đè muốn lưu
 * @returns kết quả lưu (thông báo thành công hoặc lỗi)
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

    revalidatePath(`/studio/ai/team/${role.id}`);
    revalidatePath("/studio/ai/team");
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

interface ApproveVideoRequest {
  videoId: number;
  reviewedAssetId: number | null;
  reviewedThumbnailId: number | null;
}

interface ReviewedExportCheck {
  assets: Record<string, number>;
  request: ApproveVideoRequest;
}

const STALE_EXPORT_MESSAGE = "Bản xuất đã đổi. Hãy mở lại video trước khi duyệt.";
const STALE_COVER_MESSAGE = "Bìa vừa đổi, tải lại trang rồi duyệt";

function currentReviewedExport({ assets, request }: ReviewedExportCheck): number {
  const { reviewedAssetId, reviewedThumbnailId } = request;
  const isReviewedExportCurrent = Boolean(reviewedAssetId) && Number.isSafeInteger(reviewedAssetId) && assets["long.mp4"] === reviewedAssetId;
  if (reviewedAssetId === null || !isReviewedExportCurrent) {
    throw new Error(STALE_EXPORT_MESSAGE);
  }

  if ((assets["thumbnail.jpg"] ?? null) !== reviewedThumbnailId) {
    throw new Error(STALE_COVER_MESSAGE);
  }

  return reviewedAssetId;
}

/**
 * Chủ kênh duyệt đăng một video đang `awaiting_approval`/`held` (§8.4): đổi quyết định QC thành `publish`,
 * đặt `ready` + giữ chỗ `uploading` (atomic, giống `retryPublishAction`), rồi chạy đường đăng hiện có
 * (`dispatchPublish` → workflow `publish.yml` → `pipeline/publish.ts` tải release lên YouTube).
 */
export async function approveVideo(request: ApproveVideoRequest): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };

  const { videoId, reviewedThumbnailId } = request;

  return attempt(async () => {
    if (!Number.isSafeInteger(videoId) || videoId < 1) throw new Error("ID video không hợp lệ.");

    const [v] = await db().select({ qc: videos.qc, meta: videos.meta, assets: videos.assets, chapterId: videos.chapterId, genre: series.genre, channel: series.channel })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);

    await assertPublishable(v);

    const reviewedAssetId = currentReviewedExport({ assets: v.assets, request });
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
    const ownerCopyApprovedAt = new Date().toISOString();
    const approvedMeta = requiresEditorApproval(v)
      ? sql`(${videos.meta} - 'editorApprovalAssetId') || ${JSON.stringify({ ownerCopyApprovedAt, editorApprovedAssetId: reviewedAssetId })}::jsonb`
      : sql`${videos.meta} || ${JSON.stringify({ ownerCopyApprovedAt })}::jsonb`;
    const viewedThumbnail = reviewedThumbnailId === null ? null : String(reviewedThumbnailId);
    const isViewedCover = sql`${videos.assets}->>'thumbnail.jpg' is not distinct from ${viewedThumbnail}`;
    const claimed = await db()
      .update(videos)
      .set({ meta: approvedMeta, status: readyForUpload, qc, uploadStatus: YOUTUBE_UPLOAD_RESERVED_STATUS, uploadError: null, error: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), eq(videos.qc, v.qc), sql`${videos.assets}->>'long.mp4' = ${String(reviewedAssetId)}`, isViewedCover, reviewableVideo(), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, ["none", "failed"])))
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

/** Đầu vào chung của đường trả lại video: ghi chú theo đoạn và bản xuất chủ kênh đã xem. */
type ReturnVideoRequest = {
  /** ID video cần trả lại. */
  videoId: number;
  /** Các ghi chú chưa làm sạch từ chủ kênh. */
  notes: ReturnNoteInput[];
  /** ID `long.mp4` chủ kênh đã xem. */
  reviewedAssetId: number | null;
};

/** Ghi chú trả lại gắn mốc giây `at`–`until` trong video (`until = 0` khi không định vị được). */
type ReturnNoteInput = {
  /** Giây bắt đầu đoạn được ghi chú. */
  at: number;
  /** Giây kết thúc đoạn được ghi chú. */
  until: number;
  /** Nội dung ghi chú. */
  note: string;
};

/** Trạng thái đăng sau khi trả lại: không còn lượt đăng nào đang chờ. */
const UPLOAD_STATUS_NONE = "none" as const;

/**
 * Cắt khoảng trắng và bỏ các ghi chú trắng.
 *
 * @param notes - Ghi chú thô qua biên server action (kiểu chạy thật có thể sai).
 * @returns Ghi chú còn nội dung, giữ thứ tự.
 */
function keepNonBlankNotes(notes: ReturnNoteInput[]): ReturnNoteInput[] {
  const rawNotes = Array.isArray(notes) ? notes : [];
  const trimmedNotes = rawNotes.map(({ at, until, note }) => ({ at, until, note: typeof note === "string" ? note.trim() : "" }));

  return trimmedNotes.filter(({ note }) => note !== "");
}

/**
 * Cho biết mốc giây của ghi chú hợp lệ: số hữu hạn, không âm, kết thúc không trước bắt đầu.
 *
 * @param note - Ghi chú đã làm sạch (kiểu chạy thật có thể sai).
 * @returns `false` khi `at`/`until` là NaN, vô hạn, không phải số, âm hoặc `until < at`.
 */
function hasValidTimeRange({ at, until }: ReturnNoteInput): boolean {
  const areFiniteNumbers = Number.isFinite(at) && Number.isFinite(until);

  return areFiniteNumbers && at >= 0 && until >= at;
}

/**
 * Dựng chuỗi lưu vào `meta.qcReturn.note`.
 *
 * @param notes - Ghi chú đã làm sạch, không rỗng.
 * @returns Chữ nguyên văn khi chỉ có một ghi chú chung (mốc 0/0, đường `returnVideo` cũ); ngược lại các dòng có mốc.
 */
function buildReturnNoteText(notes: ReturnNoteInput[]): string {
  const [firstNote] = notes;
  const isSingleUntimedNote = notes.length === 1 && firstNote.at === 0 && firstNote.until === 0;

  return isSingleUntimedNote ? firstNote.note : composeReturnNote(notes);
}

interface FootballDiscard {
  videoId: number;
  note: string;
  sourceAssetId: number | undefined;
}

async function discardFootballVideo({ videoId, note, sourceAssetId }: FootballDiscard): Promise<string> {
  const reason = `${FOOTBALL_DROPPED_PREFIX}${note}`;
  const dropped = JSON.stringify({ footballDropped: note });
  const meta = sql`coalesce(${videos.meta}, '{}'::jsonb) || ${dropped}::jsonb`;
  const sourceAssetText = sourceAssetId === undefined ? null : String(sourceAssetId);
  const stillReviewable = and(
    eq(videos.id, videoId), reviewableVideo(), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, [UPLOAD_STATUS_NONE, YOUTUBE_UPLOAD_FAILED_STATUS]),
    sql`${videos.assets}->>'long.mp4' is not distinct from ${sourceAssetText}::text`,
  );
  const claimed = await db().update(videos)
    .set({ status: ChapterVideoStatus.Failed, error: reason, meta, uploadStatus: UPLOAD_STATUS_NONE, uploadError: null, updatedAt: new Date() })
    .where(stillReviewable)
    .returning({ id: videos.id });
  if (!claimed.length) {
    throw new Error(FOOTBALL_DROP_REFUSED_MESSAGE);
  }

  revalidatePath("/videos", "layout");
  revalidatePath("/studio");
  revalidatePath("/studio/inbox");

  return FOOTBALL_DROPPED_DONE_MESSAGE;
}

interface ReturnedVideo {
  isCompilation: boolean;
  isDetective: boolean;
  note: string;
}

/** Bản gộp và video trinh thám được giữ lại vì hàng dựng chung không sửa được; video khác về hàng dựng. */
function describeReturn({ isCompilation, isDetective, note }: ReturnedVideo) {
  if (isCompilation) {
    return {
      status: ChapterVideoStatus.Held, error: `Bản gộp cần sửa chương nguồn rồi ghép lại. ${note}`,
      message: "Đã giữ bản gộp và ghi lý do để khâu sản xuất sửa các chương nguồn.",
    };
  }

  if (isDetective) {
    return { status: ChapterVideoStatus.Held, error: note, message: "Đã giữ lại video kèm lý do. Video này không tự dựng lại." };
  }

  return { status: ChapterVideoStatus.Queued, error: null, message: "Đã trả lại — vòng sửa tiếp theo sẽ chạy lại với ghi chú này." };
}

/**
 * Trả một video đang `awaiting_approval`/`held` về hàng sửa kèm các ghi chú theo đoạn (§8.4).
 *
 * @param request - Video, các ghi chú và `long.mp4` mà chủ kênh đã xem.
 * @returns Thông báo thành công; ghi chú rỗng bị bỏ, không còn ghi chú hoặc chuỗi ghép vượt giới hạn thì lỗi.
 *
 * @remarks Mỗi ghi chú thành một `QcIssue` `major`/`pacing`; `meta.qcReturn.note` chứa chuỗi ghép nhiều dòng vì
 * vòng sửa (`pipeline/render.ts`) chỉ đọc trường này. Điều kiện cập nhật giống nhau cho mọi đường trả lại.
 */
async function applyVideoReturn({ videoId, notes, reviewedAssetId }: ReturnVideoRequest): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };

  return attempt(async () => {
    if (!Number.isSafeInteger(videoId) || videoId < 1) throw new Error("ID video không hợp lệ.");

    const trimmedNotes = keepNonBlankNotes(notes);
    if (!trimmedNotes.length) throw new Error("Cần ghi chú lý do trả lại.");
    if (!trimmedNotes.every(hasValidTimeRange)) throw new Error("Mốc giờ của ghi chú không hợp lệ.");

    const returnNote = buildReturnNoteText(trimmedNotes);
    if (returnNoteTooLong(returnNote)) throw new Error(`Ghi chú tối đa ${MAX_RETURN_NOTE_CHARS} ký tự.`);

    const [v] = await db().select({ qc: videos.qc, assets: videos.assets, meta: videos.meta, ...videoOwnerColumns }).from(videos).where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);

    const sourceAssetId = v.assets?.["long.mp4"];
    const isReviewedAssetCurrent = (sourceAssetId ?? null) === reviewedAssetId;
    if (!isReviewedAssetCurrent) throw new Error("Bản xuất đã đổi. Hãy mở lại video trước khi trả lại.");
    if (isFootballStory(v)) return discardFootballVideo({ videoId, note: returnNote, sourceAssetId });

    const isDetective = isDetectiveStory(v);
    if (!isDetective) assertCommonWriting(v);

    const issues: QcIssue[] = trimmedNotes.map(({ at, until, note }) => ({ at, until, criterion: "pacing", severity: "major", note, suggestion: note }));
    const isCompilation = Boolean(v.meta?.compilation);
    const base = v.qc ?? emptyQc();
    const qc: VideoQc = { ...base, issues: [...base.issues, ...issues] };
    const meta = sql`coalesce(${videos.meta}, '{}'::jsonb) || ${JSON.stringify({ qcReturn: { note: returnNote, sourceAssetId } })}::jsonb`;
    const outcome = describeReturn({ isCompilation, isDetective, note: returnNote });
    const sourceAssetText = sourceAssetId === undefined ? null : String(sourceAssetId);
    const claimed = await db()
      .update(videos)
      .set({ status: outcome.status, qc, meta, error: outcome.error, uploadStatus: UPLOAD_STATUS_NONE, uploadError: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), reviewableVideo(), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, [UPLOAD_STATUS_NONE, "failed"]),
        sql`${videos.assets}->>'long.mp4' is not distinct from ${sourceAssetText}::text`))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không trả lại được: video không ở hàng chờ duyệt/giữ lại.");

    revalidatePath("/videos", "layout");
    revalidatePath("/studio");
    revalidatePath("/studio/inbox");

    return outcome.message;
  });
}

/**
 * Chủ kênh trả lại một video đang `awaiting_approval`/`held` (§8.4) kèm một ghi chú chung: thành một lỗi QC
 * `major` (tiêu chí `pacing`, `at`/`until` = 0 vì ghi chú tay không định vị được giây), đưa video về `queued`
 * kèm `meta.qcReturn` để lượt render tới (`revise:<id>`) nhắc QC AI chú ý đúng chỗ bị trả.
 *
 * @param videoId - ID video cần trả lại.
 * @param note - Lý do trả lại; được cắt khoảng trắng hai đầu.
 * @param reviewedAssetId - ID `long.mp4` chủ kênh đã xem; lệch bản hiện tại thì từ chối.
 * @returns Thông báo thành công hoặc lỗi.
 */
export async function returnVideo(videoId: number, note: string, reviewedAssetId: number | null): Promise<ActionState> {
  return applyVideoReturn({ videoId, notes: [{ at: 0, until: 0, note }], reviewedAssetId });
}

/**
 * Trả lại video kèm nhiều ghi chú, mỗi ghi chú gắn một đoạn thời gian trên timeline trang video.
 *
 * @param videoId - ID video cần trả lại.
 * @param notes - Ghi chú với mốc giây `at`/`until`; ghi chú trắng bị bỏ.
 * @param reviewedAssetId - ID `long.mp4` chủ kênh đã xem; lệch bản hiện tại thì từ chối.
 * @returns Thông báo thành công hoặc lỗi (không có ghi chú, chuỗi ghép quá dài, bản xuất đã đổi…).
 */
export async function returnVideoWithNotes(videoId: number, notes: ReturnNoteInput[], reviewedAssetId: number | null): Promise<ActionState> {
  return applyVideoReturn({ videoId, notes, reviewedAssetId });
}
