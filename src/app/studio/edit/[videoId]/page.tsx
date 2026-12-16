import "../film-desk.css";
import { Clapperboard, Download } from "lucide-react";
import { ExportReviewWorkspace } from "@/components/crew/export-review-workspace";
import { WorkspaceBackLink } from "@/components/workspace-back-link";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AiEditingAssistant } from "@/components/crew/ai-editing-assistant";
import { TimelineEditor } from "@/components/crew/timeline-editor";
import { loadAssistantView } from "@/lib/crew/ai-editing-store";
import { editorSceneMedia } from "@/lib/crew/editor-media";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";
import { isLifeStory } from "@/lib/story/life";
import { legacyEditorHref, legacyEditorRedirect } from "@/lib/studio/editor-href";

/** Video không có nguồn tương ứng vẫn xem và tải được bản đã xuất. */
export default function StudioVideoEditPage({ params, searchParams }: PageProps<"/studio/edit/[videoId]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang mở Xưởng xuất video…</p>}>
      <StudioVideoEdit params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function StudioVideoEdit({ params, searchParams }: PageProps<"/studio/edit/[videoId]">) {
  await connection();
  const { videoId: rawId } = await params;
  const videoId = Number(rawId);
  if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(videoId) || videoId < 1) notFound();
  const [video, search] = await Promise.all([loadManualEditorVideo(videoId), searchParams]);
  if (!video) notFound();
  const lifeTarget = legacyEditorRedirect({ videoId, life: isLifeStory(video), search });
  if (lifeTarget) redirect(lifeTarget);
  const { v, asset, shot } = search;
  const requestedExport = asset ?? v;
  const currentHref = isLifeStory(video) ? legacyEditorHref(videoId) : `/studio/edit/${videoId}`;
  if (requestedExport !== undefined && requestedExport !== String(video.assetId)) {
    return (
      <section className="glass space-y-3 rounded-xl p-4">
        <WorkspaceBackLink fallbackHref="/studio/edit" className="btn-secondary inline-flex">← Quay lại</WorkspaceBackLink>
        <h1 className="text-lg font-semibold">Bản xuất được chọn không còn là bản hiện tại</h1>
        <p className="text-base text-muted">Mở lại bản xuất hiện tại trước khi chỉnh timeline.</p>
        <Link href={currentHref} className="btn-secondary inline-flex">Mở bản xuất hiện tại</Link>
      </section>
    );
  }
  const url = `/api/videos/${videoId}/long.mp4${video.assetId ? `?v=${video.assetId}` : ""}`;
  const canRender = Boolean(video.source?.bundle && !video.youtubeVideoId &&
    (video.status !== "rendering" || video.leaseExpired || video.legacy) && video.uploadStatus !== "uploading");
  const canPublish = video.status === "ready" && !video.youtubeVideoId && video.uploadStatus !== "uploading";
  const source = video.source && { ...video.source, bundle: undefined };
  const savedOps = video.draft?.ops ?? [];
  const assistant = video.source ? await loadAssistantView({ videoId, source: video.source, qc: video.qc, ops: savedOps }) : null;
  const assistantReadOnly = video.status === "rendering" || video.status === "published" ||
    video.uploadStatus === "uploading" || Boolean(video.youtubeVideoId);
  const media = editorSceneMedia({ videoId, assets: video.assets });
  const initialShotId = requestedExport === String(video.assetId) && typeof shot === "string" &&
    source?.shots.some(({ id }) => id === shot) ? shot : undefined;

  return (
    <div className="film-workspace">
      <header className="film-workspace-header">
        <div className="flex min-w-0 items-center gap-3">
          <WorkspaceBackLink fallbackHref="/studio/edit" className="btn-secondary">← Quay lại</WorkspaceBackLink>
          <Clapperboard size={19} className="shrink-0 text-accent-2" aria-hidden />
          <div className="min-w-0">
            <Link href="/studio/edit" className="text-sm text-muted hover:underline">Xưởng dựng phim</Link>
            <h1 className="truncate text-lg font-semibold">{video.title}</h1>
          </div>
        </div>
        {video.assetId && <div className="flex items-center gap-3"><span className="text-sm text-muted">Bản xuất #{video.assetId}</span>
          <a href={url} download="long.mp4" className="btn-secondary inline-flex items-center gap-2"><Download size={15} />Tải video</a></div>}
      </header>
      {source && (
        <TimelineEditor
          key={source.assetId} videoId={videoId} url={url} source={source} savedOps={savedOps}
          media={media} initialShotId={initialShotId} canRender={canRender} canPublish={canPublish}
          assistant={assistant && <AiEditingAssistant videoId={videoId} assetId={source.assetId} readOnly={assistantReadOnly} view={assistant} />}
        />
      )}
      {!source && video.assetId && <ExportReviewWorkspace key={video.assetId} url={url} assetId={video.assetId} media={media} />}
      {!source && !video.assetId && <p className="glass rounded-2xl p-4 text-base text-muted">Video chưa có bản dựng để xem. Quay lại sau khi video dựng xong.</p>}
    </div>
  );
}
