import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TimelineEditor } from "@/components/crew/timeline-editor";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";

/** Video không có nguồn tương ứng vẫn xem và tải được bản đã xuất. */
export default function StudioVideoEditPage({ params }: PageProps<"/studio/edit/[videoId]">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang mở Xưởng xuất video…</p>}>
      <StudioVideoEdit params={params} />
    </Suspense>
  );
}

async function StudioVideoEdit({ params }: Pick<PageProps<"/studio/edit/[videoId]">, "params">) {
  await connection();
  const { videoId: rawId } = await params;
  const videoId = Number(rawId);
  if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(videoId) || videoId < 1) notFound();
  const video = await loadManualEditorVideo(videoId);
  if (!video) notFound();
  const url = `/api/videos/${videoId}/long.mp4${video.assetId ? `?v=${video.assetId}` : ""}`;
  const canRender = Boolean(video.source?.bundle && !video.youtubeVideoId &&
    (video.status !== "rendering" || video.leaseExpired || video.legacy) && video.uploadStatus !== "uploading");
  const canPublish = video.status === "ready" && !video.youtubeVideoId && video.uploadStatus !== "uploading";
  const source = video.source && { ...video.source, bundle: undefined };

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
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
        <TimelineEditor key={source.assetId} videoId={videoId} url={url} source={source} savedOps={video.draft?.ops ?? []} canRender={canRender} canPublish={canPublish} />
      ) : (
        <section className="space-y-3">
          {video.assetId && <video controls preload="metadata" src={url} className="aspect-video w-full rounded-lg bg-black" />}
          <p className="text-sm text-muted">{video.assetId ? "Bản xuất này chưa có timeline gắn với tệp video." : "Video chưa có bản dựng để xem."}</p>
        </section>
      )}
    </main>
  );
}
