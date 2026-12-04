import type { ReactNode } from "react";
import { assetUrl } from "@/lib/asset-url";
import type { FlowData } from "@/lib/flow/model";

export function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-dashed border-border/70 py-2.5 text-[13px] last:border-b-0 last:pb-0 first:pt-0">
      <span className="shrink-0 text-muted">{k}</span>
      <span className="min-w-0 break-words text-right font-medium text-zinc-100">{v}</span>
    </div>
  );
}

export function PublicationLinks({ video }: { video: FlowData["video"] }) {
  const { youtubeVideoId, youtubeShortId } = video;
  const batch = video.meta?.companionShort;
  if (batch && (batch.youtubeId !== youtubeVideoId || assetUrl(video.id, "long.mp4", batch.sourceAssetId) !== video.files["long.mp4"])) {
    return <Row k="Shorts" v="Loạt Short thuộc bản xuất trước." />;
  }
  if (batch) {
    return (
      <>
        <Row k="Video dài" v={<a className="text-sky-400 underline" href={`https://youtu.be/${youtubeVideoId}`}>{video.meta?.title}</a>} />
        {batch.error && <p role="status">{batch.error}</p>}
        {batch.clips?.map((clip, index) => (
          <Row key={`${clip.start}-${clip.end}`} k={`Short ${index + 1}`} v={
            <div className="space-y-1">
              <div>{clip.title}</div>
              {clip.facebookReel && <p>Facebook Reels · {clip.facebookReel.id
                ? <a className="text-sky-400 underline" href={`https://www.facebook.com/reel/${encodeURIComponent(clip.facebookReel.id)}`}>Đã lên lịch</a>
                : { reconcile: "Cần đối chiếu trên Page", queued: "Chờ đăng", scheduled: "Đã lên lịch" }[clip.facebookReel.status]}
                {clip.facebookReel.error && ` · ${clip.facebookReel.error}`}</p>}
              {clip.error && <p>{clip.error}</p>}
              {clip.youtubeId && clip.status === "published" && (
                <div className="flex flex-wrap justify-end gap-3 text-sky-400 underline">
                  <a href={`https://youtu.be/${clip.youtubeId}`}>Xem Short</a>
                  <a href={`https://studio.youtube.com/video/${encodeURIComponent(clip.youtubeId)}/edit`}>Gắn video có liên quan</a>
                  {clip.assetId && <a href={`/api/videos/${video.id}/short-${index + 1}.mp4?v=${clip.assetId}`}>Tải MP4 cho TikTok</a>}
                </div>
              )}
            </div>
          } />
        ))}
        {batch.clips?.some(clip => clip.status === "published") && (
          <a className="text-sky-400 underline" href="https://www.tiktok.com/upload" target="_blank" rel="noopener noreferrer">Mở trang đăng TikTok</a>
        )}
      </>
    );
  }
  let shortStatus = "Chưa có bản dựng dọc";
  if (youtubeShortId) shortStatus = "Đã tải lên YouTube";
  else if (video.files["short.mp4"]) shortStatus = "Đã có bản dựng dọc";
  const link = (id: string) => (
    <a href={`https://youtu.be/${id}`} target="_blank" className="text-sky-400 underline">
      youtu.be/{id}
    </a>
  );
  return (
    <>
      <Row k="Short" v={shortStatus} />
      {youtubeVideoId && <Row k="Link video" v={link(youtubeVideoId)} />}
      {youtubeShortId && <Row k="Link Short" v={link(youtubeShortId)} />}
      {youtubeVideoId && youtubeShortId && (
        <Row k="Video có liên quan" v={
          <a href={`https://studio.youtube.com/video/${encodeURIComponent(youtubeShortId)}/edit`} target="_blank" rel="noopener noreferrer" className="text-sky-400 underline">
            Chọn {video.meta?.title || "video dài của tập này"} trong YouTube Studio
          </a>
        } />
      )}
    </>
  );
}
