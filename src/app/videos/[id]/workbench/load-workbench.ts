import { isStudioAuthorized } from "@/lib/studio-auth";
import { assetUrl } from "@/lib/asset-url";
import { readEditorDesk, type EditorDeskRecord } from "@/lib/radio-editor/desk";
import { editorPublishDecision, editorPublishFactsOf, initialSegmentIndex, requestedExportMismatch } from "@/lib/radio-editor/desk-policy";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { RadioMediaFile } from "@/lib/radio-editor/enums/RadioMediaFile.enum";
import { readRadioExportStatus } from "@/lib/radio-editor/export";
import { radioDraftRestriction } from "@/lib/radio-editor/publication";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readRadioHistory } from "@/lib/radio-editor/storage";
import type { RadioEditorModel } from "@/lib/radio-editor/types";
import { legacyEditorHref, videoEditorHref, type EditorSearch } from "@/lib/studio/editor-href";
import type { RadioDesk } from "./desk-view";
import type { RadioEditorProps } from "../edit/use-radio-draft";
import { loadVideoDetail, type VideoDetail } from "../load-video-detail";
import { buildTimelineModel } from "../timeline/timeline-data";
import { ASSET_PARAM, SEGMENT_PARAM, SHOT_PARAM, VERSION_PARAM } from "./constants/workbench.constant";
import { WorkbenchLoadKind } from "./enums/WorkbenchLoadKind.enum";
import { showsRenderProgress } from "./render-progress-view";
import { toWorkbenchTracks, type WorkbenchTracks } from "./workbench-tracks";

/** Video cần mở và query của trang. */
export interface WorkbenchRequest {
  /** Video đã qua `parseId`. */
  videoId: number;
  /** Query của trang như Next đưa vào. */
  search: EditorSearch;
}

/** Dữ liệu chỉ có ở video Chuyện đời có mô hình biên tập. */
export interface WorkbenchEditorBundle extends RadioEditorProps {
  /** Tải về, duyệt/đăng và nháp cũ của video. */
  desk: RadioDesk;
  /** Lý do không sửa được video, null khi sửa được. */
  editRestriction: string | null;
  /** Có lượt xuất đang chờ hoặc đang chạy. */
  activeJob: boolean;
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  hasExportChanges: boolean;
  /** Các file của Release hiện tại, để xem bản đã xuất khi chưa có đoạn nào. */
  assets: Record<string, number>;
}

/** Kết quả tải dữ liệu của trang xưởng. */
export type WorkbenchLoad =
  | { kind: WorkbenchLoadKind.Missing }
  | { kind: WorkbenchLoadKind.Stale; videoId: number }
  | { kind: WorkbenchLoadKind.Redirect; href: string }
  | { kind: WorkbenchLoadKind.Ready; detail: VideoDetail; tracks: WorkbenchTracks; editor: WorkbenchEditorBundle | null };

/** Dữ liệu Chuyện đời đọc cùng một thời điểm. */
interface LifeSources {
  /** Mô hình biên tập, null khi video không có timeline biên tập. */
  model: RadioEditorModel | null;
  /** Lịch sử chỉnh sửa. */
  history: RadioEditorProps["history"];
  /** Lượt xuất gần nhất. */
  job: RadioEditorProps["job"];
  /** Trạng thái duyệt/đăng, null khi video không có hoặc không phải Chuyện đời. */
  desk: EditorDeskRecord | null;
}

/** Không đủ điều kiện mở xưởng. */
const MISSING: WorkbenchLoad = { kind: WorkbenchLoadKind.Missing };

/**
 * Giá trị chuỗi của một tham số query.
 *
 * @param value - Giá trị Next đưa vào, có thể là mảng khi lặp tham số.
 * @returns Chuỗi, hoặc undefined khi không phải chuỗi đơn.
 */
function queryText(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Bản xuất người dùng yêu cầu mở: `asset` ưu tiên hơn `v` như màn cũ.
 *
 * @param search - Query của trang.
 * @returns Mã bản xuất dạng chuỗi, undefined khi không yêu cầu.
 */
function requestedExport(search: EditorSearch): string | undefined {
  return queryText(search[ASSET_PARAM]) ?? queryText(search[VERSION_PARAM]);
}

/**
 * Đường tải bản dài đang xem.
 *
 * @param videoId - Video.
 * @param assetId - Bản dài hiện tại, null khi chưa có.
 * @returns Đường tải, null khi chưa có bản xuất.
 */
function downloadUrlOf(videoId: number, assetId: number | null): string | null {
  if (assetId === null) return null;

  return assetUrl(videoId, RadioMediaFile.Long, assetId);
}

/**
 * Đọc song song lịch sử, lượt xuất, trạng thái duyệt và mô hình biên tập của video Chuyện đời.
 *
 * @param videoId - Video Chuyện đời.
 * @returns Các nguồn đã đọc cùng một thời điểm.
 */
async function loadLifeSources(videoId: number): Promise<LifeSources> {
  const [history, job, desk] = await Promise.all([readRadioHistory(videoId), readRadioExportStatus(videoId), readEditorDesk(videoId)]);
  const model = await loadRadioEditor(videoId, history.entries);

  return { model, history, job, desk };
}

/**
 * Gói dữ liệu biên tập: quyết định duyệt, nháp cũ và khoá sửa.
 *
 * @param sources - Nguồn Chuyện đời đã đọc, đã có mô hình và trạng thái duyệt.
 * @param model - Mô hình biên tập của video.
 * @param desk - Trạng thái duyệt/đăng.
 * @returns Gói dữ liệu cho xưởng.
 */
function buildEditorBundle({ history, job }: LifeSources, model: RadioEditorModel, desk: EditorDeskRecord): WorkbenchEditorBundle {
  const { videoId, currentAssetId } = model;
  const hasExportChanges = Boolean(model.hasExportChanges);
  const activeJob = job?.status === RadioJobStatus.Queued || job?.status === RadioJobStatus.Running;
  const facts = editorPublishFactsOf({ desk, currentAssetId, hasExportChanges, activeJob });
  const decision = editorPublishDecision(facts);
  const legacyDraft = desk.legacyDraftOps > 0 ? { ops: desk.legacyDraftOps, href: legacyEditorHref(videoId) } : null;
  const downloadUrl = downloadUrlOf(videoId, currentAssetId);
  const editRestriction = radioDraftRestriction(model);

  const deskView = { videoId, assetId: currentAssetId, downloadUrl, decision, legacyDraft };

  return { model, history, job, desk: deskView, editRestriction, activeJob, hasExportChanges, assets: desk.assets };
}

/**
 * Dựng mô hình bốn làn từ chi tiết video và mô hình biên tập nếu có.
 *
 * @param detail - Chi tiết video.
 * @param model - Mô hình biên tập, null với kênh khác.
 * @returns Mô hình làn dùng chung.
 */
function buildTracks(detail: VideoDetail, model: RadioEditorModel | null): WorkbenchTracks {
  const { card, longAssetId } = detail.panel;
  const timeline = buildTimelineModel({ videoId: card.id, index: detail.storyboard, longAssetId, progress: detail.progress });

  return toWorkbenchTracks({ editor: model, timeline, durationSec: card.durationSec, music: detail.music });
}

/**
 * Quyết định cần chuyển hướng hoặc báo bản cũ trước khi mở xưởng Chuyện đời.
 *
 * @param request - Video và query.
 * @param model - Mô hình biên tập đang mở.
 * @returns Stale khi bản được chọn lệch bản hiện tại; Redirect khi `?shot=` hợp lệ mà chưa có `seg`; null khi mở bình thường.
 */
function guardLifeRequest({ videoId, search }: WorkbenchRequest, model: RadioEditorModel): WorkbenchLoad | null {
  const requested = requestedExport(search);
  if (requestedExportMismatch({ requested, currentAssetId: model.currentAssetId })) return { kind: WorkbenchLoadKind.Stale, videoId };

  const shot = queryText(search[SHOT_PARAM]);
  const segmentIndex = initialSegmentIndex({ segments: model.segments, shot, assetConfirmed: requested !== undefined });
  const hasSegmentParam = queryText(search[SEGMENT_PARAM]) !== undefined;
  if (segmentIndex === undefined || hasSegmentParam) return null;

  const href = `${videoEditorHref({ videoId, life: true })}?${SEGMENT_PARAM}=${segmentIndex}`;

  return { kind: WorkbenchLoadKind.Redirect, href };
}

/**
 * Trang có phải mở màn tiến độ dựng thay cho xưởng không.
 *
 * @param detail - Chi tiết video.
 * @returns Đúng khi lượt dựng radio đang chờ, đang chạy hoặc lỗi mà không còn bản cũ.
 */
export function opensRenderProgress(detail: VideoDetail): boolean {
  const { card, longAssetId } = detail.panel;
  const hasArtQueue = detail.webImages.length > 0;
  const hasExport = Boolean(longAssetId);

  return showsRenderProgress({ status: card.status, isRadio: detail.isRadio, hasArtQueue, hasExport });
}

/**
 * Tải dữ liệu để dựng xưởng của một video.
 *
 * @remarks
 * Phải gọi dưới `connection()` trong Suspense. Chỉ video Chuyện đời mới đọc lịch sử, lượt xuất và trạng thái duyệt;
 * kênh khác dùng storyboard và không có dữ liệu biên tập.
 *
 * @param request - Video và query của trang.
 * @returns Missing, Stale, Redirect hoặc Ready kèm chi tiết video, bốn làn và gói biên tập (null với kênh khác).
 */
export async function loadWorkbench(request: WorkbenchRequest): Promise<WorkbenchLoad> {
  if (!(await isStudioAuthorized())) return MISSING;

  const detail = await loadVideoDetail(request.videoId);
  if (!detail) return MISSING;
  if (!detail.panel.life) return { kind: WorkbenchLoadKind.Ready, detail, tracks: buildTracks(detail, null), editor: null };

  const sources = await loadLifeSources(request.videoId);
  const { model, desk } = sources;
  if (!desk) return MISSING;
  if (!model) return { kind: WorkbenchLoadKind.Ready, detail, tracks: buildTracks(detail, null), editor: null };

  const guard = opensRenderProgress(detail) ? null : guardLifeRequest(request, model);
  if (guard) return guard;

  const editor = buildEditorBundle(sources, model, desk);

  return { kind: WorkbenchLoadKind.Ready, detail, tracks: buildTracks(detail, model), editor };
}
