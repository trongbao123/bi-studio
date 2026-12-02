import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiEditingAssistant } from "@/components/crew/ai-editing-assistant";
import { TimelineEditor } from "@/components/crew/timeline-editor";
import { loadAssistantView } from "@/lib/crew/ai-editing-store";
import { editorSceneMedia } from "@/lib/crew/editor-media";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";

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
  const [video, { v, asset, shot }] = await Promise.all([loadManualEditorVideo(videoId), searchParams]);
  if (!video) notFound();
  const requestedExport = asset ?? v;
  if (requestedExport !== undefined && requestedExport !== String(video.assetId)) {
    return (
      <section className="glass space-y-3 rounded-xl p-4">
        <h1 className="text-lg font-semibold">Bản xuất được chọn không còn là bản hiện tại</h1>
        <p className="text-sm text-muted">Mở lại bản xuất hiện tại trước khi chỉnh timeline.</p>
        <Link href={`/studio/edit/${videoId}`} className="btn-secondary inline-flex">Mở bản xuất hiện tại</Link>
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
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/videos/${videoId}`} className="text-sm text-muted hover:text-gold">← Chi tiết video</Link>
          <h1 className="mt-2 text-2xl font-semibold">Xưởng xuất video</h1>
          <p className="text-sm text-muted">{video.title}</p>
          {video.assetId && <p className="mt-1 text-xs text-muted">Bản xuất #{video.assetId}</p>}
        </div>
        {video.assetId && <a href={url} download="long.mp4" className="btn-secondary">Tải bản đã dựng</a>}
      </div>
      {source ? (
        <TimelineEditor
          key={source.assetId} videoId={videoId} url={url} source={source} savedOps={savedOps}
          media={media} initialShotId={initialShotId} canRender={canRender} canPublish={canPublish}
          assistant={assistant && <AiEditingAssistant videoId={videoId} assetId={source.assetId} readOnly={assistantReadOnly} view={assistant} />}
        />
      ) : (
        <section className="space-y-3">
          {video.assetId && <video controls preload="metadata" src={url} className="aspect-video w-full rounded-lg bg-black" />}
          <p className="text-sm text-muted">{video.assetId ? "Bản xuất này chưa có timeline gắn với tệp video." : "Video chưa có bản dựng để xem."}</p>
        </section>
      )}
    </div>
  );
}
