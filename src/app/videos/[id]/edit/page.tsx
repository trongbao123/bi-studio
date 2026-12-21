import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Download } from "lucide-react";
import { ExportReviewWorkspace } from "@/components/crew/export-review-workspace";
import { editorSceneMedia } from "@/lib/crew/editor-media";
import { parseId } from "@/lib/params";
import { assetUrl } from "@/lib/asset-url";
import { EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { readEditorDesk, type EditorDeskRecord } from "@/lib/radio-editor/desk";
import { editorPublishDecision, editorPublishFactsOf, initialSegmentIndex, requestedExportMismatch } from "@/lib/radio-editor/desk-policy";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { RadioMediaFile } from "@/lib/radio-editor/enums/RadioMediaFile.enum";
import { readRadioExportStatus } from "@/lib/radio-editor/export";
import { loadRadioEditor } from "@/lib/radio-editor/read";
import { readRadioHistory } from "@/lib/radio-editor/storage";
import type { RadioEditorModel } from "@/lib/radio-editor/types";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { legacyEditorHref, type EditorSearch } from "@/lib/studio/editor-href";
import "@/app/studio/edit/film-desk.css";
import "./editor.css";
import { RadioEditor } from "./editor";

/** Tham số `seg` mà trình sửa dùng để chọn đoạn. */
const SEGMENT_PARAM = "seg";

/** Cỡ biểu tượng trên nút tải về. */
const ICON_SIZE = 15;

/** Giá trị đầu tiên là chuỗi của một tham số query. */
function queryText(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Bản dài người dùng yêu cầu mở: `asset` ưu tiên hơn `v` như màn cũ. */
function requestedExport(search: EditorSearch): string | undefined {
  return queryText(search.asset) ?? queryText(search.v);
}

/**
 * Địa chỉ của chính màn này, giữ nguyên tới khi màn cũ bị gỡ.
 *
 * @param videoId - Video đang mở.
 * @returns Đường dẫn `/videos/<id>/edit`.
 */
function editorPageHref(videoId: number): string {
  const href = `/videos/${videoId}/edit`;

  return href;
}

/** Đường tải bản dài đang xem. */
function downloadUrlOf(videoId: number, assetId: number | null): string | null {
  if (assetId === null) return null;

  return assetUrl(videoId, RadioMediaFile.Long, assetId);
}

/** Trang báo bản xuất được chọn không còn là bản hiện tại. */
function StaleExport({ videoId }: { videoId: number }) {
  return (
    <section className="glass space-y-3 rounded-xl p-4">
      <h1 className="text-lg font-semibold">{EDITOR_DESK_MESSAGE.staleExportTitle}</h1>
      <p className="text-base text-muted">{EDITOR_DESK_MESSAGE.staleExportHint}</p>
      <Link href={editorPageHref(videoId)} className="btn-secondary inline-flex">Mở bản xuất hiện tại</Link>
    </section>
  );
}

/** Video chưa có đoạn nào để chỉnh: báo rõ và vẫn cho xem, tải bản đã xuất. */
function NoSource({ model, desk }: { model: RadioEditorModel; desk: EditorDeskRecord }) {
  const { videoId, currentAssetId } = model;
  const downloadUrl = downloadUrlOf(videoId, currentAssetId);
  const media = editorSceneMedia({ videoId, assets: desk.assets });

  return (
    <div className="film-workspace space-y-3">
      <section className="glass space-y-2 rounded-xl p-4">
        <Link href={`/videos/${videoId}`} className="text-sm text-muted hover:underline">← Về trang video</Link>
        <h1 className="text-lg font-semibold">{model.title}</h1>
        <h2 className="text-base font-semibold">{EDITOR_DESK_MESSAGE.noSourceTitle}</h2>
        <p className="text-base text-muted">{model.readOnlyReason ?? EDITOR_DESK_MESSAGE.noSourceHint}</p>
        {downloadUrl && (
          <a href={downloadUrl} download="long.mp4" className="btn-secondary inline-flex items-center gap-2"><Download size={ICON_SIZE} />Tải về bản dài</a>
        )}
      </section>
      {currentAssetId !== null && downloadUrl !== null && <ExportReviewWorkspace key={currentAssetId} url={downloadUrl} assetId={currentAssetId} media={media} />}
    </div>
  );
}

/** Mỗi lần mở trang lấy lịch sử, bản sửa và trạng thái duyệt từ cùng một thời điểm. */
async function EditorPage({ params, searchParams }: PageProps<"/videos/[id]/edit">) {
  await connection();
  if (!(await isStudioAuthorized())) notFound();
  const videoId = parseId((await params).id);
  const search = await searchParams;
  const [history, job, desk] = await Promise.all([readRadioHistory(videoId), readRadioExportStatus(videoId), readEditorDesk(videoId)]);
  const model = await loadRadioEditor(videoId, history.entries);
  if (!model || !desk) notFound();

  const requested = requestedExport(search);
  if (requestedExportMismatch({ requested, currentAssetId: model.currentAssetId })) return <StaleExport videoId={videoId} />;

  const segmentIndex = initialSegmentIndex({ segments: model.segments, shot: queryText(search.shot), assetConfirmed: requested !== undefined });
  if (segmentIndex !== undefined && queryText(search[SEGMENT_PARAM]) === undefined) {
    redirect(`${editorPageHref(videoId)}?${SEGMENT_PARAM}=${segmentIndex}`);
  }
  if (!model.segments.length) return <NoSource model={model} desk={desk} />;

  const activeJob = job?.status === RadioJobStatus.Queued || job?.status === RadioJobStatus.Running;
  const facts = editorPublishFactsOf({ desk, currentAssetId: model.currentAssetId, hasExportChanges: Boolean(model.hasExportChanges), activeJob });
  const decision = editorPublishDecision(facts);
  const legacyDraft = desk.legacyDraftOps > 0 ? { ops: desk.legacyDraftOps, href: legacyEditorHref(videoId) } : null;
  const deskView = { videoId, assetId: model.currentAssetId, downloadUrl: downloadUrlOf(videoId, model.currentAssetId), decision, legacyDraft };

  return <RadioEditor model={model} history={history} job={job} desk={deskView} />;
}

/** Vỏ tải cho dữ liệu studio theo request. */
export default function Page(props: PageProps<"/videos/[id]/edit">) {
  return (
    <Suspense fallback={<p role="status">Đang mở Xưởng phim…</p>}>
      <EditorPage {...props} />
    </Suspense>
  );
}
