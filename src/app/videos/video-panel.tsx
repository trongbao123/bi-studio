import { CircleAlert, ExternalLink, Film, Grid2x2, TriangleAlert, Workflow } from "lucide-react";
import Link from "next/link";
import { assetUrl } from "@/lib/asset-url";
import { channelName } from "@/lib/channel-filter";
import { videoPanel } from "@/lib/studio";
import { videoTitle } from "@/components/studio-cards";
import { PanelActions } from "./hub-client";
import { PanelShorts } from "./panel-shorts";
import { STAGE, formatDuration } from "./video-row";

const VN_TIME: Intl.DateTimeFormatOptions = { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
const PERCENT_SCALE = 100;
const APPROVABLE = new Set(["awaiting_approval", "held"]);
const RERENDERABLE = new Set(["failed", "ready", "held", "awaiting_approval", "queued"]);

/** Panel phải của trang Video: xem bản xuất + thông tin + đúng các thao tác hợp lệ với trạng thái hiện tại. */
export async function VideoPanel({ id }: { id: number }) {
  const panel = await videoPanel(id);
  if (!panel) return <p className="rounded-lg border border-border bg-surface-1 p-5 text-sm text-muted">Không tìm thấy video #{id}.</p>;
  const { card: video, longAssetId, qcScore, qcEngine, aiQcGap, uploadError, updatedAt, shorts } = panel;
  const stage = STAGE[video.status];
  const title = videoTitle(video);
  const poster = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : undefined);
  const published = Boolean(video.youtubeVideoId);
  const error = video.error || (video.uploadStatus === "failed" ? uploadError : null);
  const facts: [string, string][] = [
    ["Truyện", video.seriesTitle],
    ["Kênh", channelName(video.channel)],
    ["Chương", video.compilation ? `${video.compilation.from}–${video.compilation.to}` : `${video.chapterNo} · ${video.chapterTitle}`],
    ["Thời lượng", formatDuration(video.durationSec) ?? "—"],
    ...(qcEngine ? [["Máy chấm QC", qcEngine === "cpu" ? "CPU runner" : "Kaggle"]] as [string, string][] : []),
    ...(qcScore !== null ? [["Điểm QC", String(Math.round(qcScore * 10) / 10)] as [string, string]] : []),
    ...(video.publishAt ? [[published ? "Đăng lúc" : "Hẹn đăng", new Date(video.publishAt).toLocaleString("vi-VN", VN_TIME)] as [string, string]] : []),
    ["Cập nhật", new Date(updatedAt).toLocaleString("vi-VN", VN_TIME)],
  ];

  return (
    <article className="overflow-hidden rounded-lg border border-border bg-surface-1">
      <div className="aspect-video bg-black">
        <Media videoId={video.id} assetId={longAssetId} poster={poster} />
      </div>
      <div className="space-y-4 p-4">
        <header className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs">
            <span className={`rounded px-1.5 py-0.5 font-medium ${stage.chip}`}>
              {stage.label}{video.pct != null ? ` ${Math.round(video.pct * PERCENT_SCALE)}%` : ""}
            </span>
            <span className="text-muted">#{video.id}</span>
            {video.ytPrivacy && <span className="text-muted">· {video.ytPrivacy}</span>}
          </div>
          <h2 className="text-base font-semibold leading-snug">{title}</h2>
          {video.live && <p className="text-xs text-cyan-300">{video.live}</p>}
        </header>

        {error && (
          <p className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-red-200">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /><span className="line-clamp-4 break-words">{error}</span>
          </p>
        )}

        {aiQcGap && video.status === "awaiting_approval" && (
          <p role="status" className="flex items-start gap-2 rounded-md border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /><span>QC máy đã đạt. AI chưa chấm đủ các cửa sổ mẫu. Chủ kênh cần xem bản xuất trước khi duyệt.</span>
          </p>
        )}

        <PanelActions
          key={video.id}
          videoId={video.id}
          assetId={longAssetId}
          canApprove={APPROVABLE.has(video.status) && !published}
          canRerender={RERENDERABLE.has(video.status) && !published && video.uploadStatus !== "uploading"}
          canRepublish={!published && video.status === "ready" && video.uploadStatus === "failed"}
        />

        <PanelShorts shorts={shorts} legacyShortId={video.youtubeShortId} />

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
          {facts.map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 truncate" title={v}>{v}</dd></div>
          ))}
        </dl>

        <nav className="flex flex-wrap gap-1.5 border-t border-border pt-3 text-xs" aria-label="Mở công cụ">
          <Link href={`/videos/${video.id}`} className="btn-secondary inline-flex items-center gap-1.5 !px-2.5 !py-1"><Workflow className="size-3.5" aria-hidden="true" /> Tiến trình</Link>
          <Link href={`/studio/pipeline/${video.id}`} className="btn-secondary inline-flex items-center gap-1.5 !px-2.5 !py-1"><Grid2x2 className="size-3.5" aria-hidden="true" /> Phân cảnh</Link>
          <Link href={`/studio/edit/${video.id}`} className="btn-secondary inline-flex items-center gap-1.5 !px-2.5 !py-1"><Film className="size-3.5" aria-hidden="true" /> Dựng phim</Link>
          {video.youtubeVideoId && (
            <a href={`https://studio.youtube.com/video/${video.youtubeVideoId}/edit`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-1.5 !px-2.5 !py-1">
              <ExternalLink className="size-3.5" aria-hidden="true" /> YouTube Studio
            </a>
          )}
        </nav>
      </div>
    </article>
  );
}

/** Player bản xuất long.mp4; chưa có thì ảnh bìa; chưa có cả bìa thì chữ báo. */
function Media({ videoId, assetId, poster }: { videoId: number; assetId: number | null; poster: string | undefined }) {
  if (assetId) return (
    <video key={assetId} controls preload="none" poster={poster} className="size-full" src={`/api/videos/${videoId}/long.mp4?v=${assetId}`}>
      <track kind="captions" />
    </video>
  );
  // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect
  if (poster) return <img src={poster} alt="" className="size-full object-cover opacity-80" />;
  return <div className="grid size-full place-items-center text-xs text-muted">Chưa có bản xuất</div>;
}
