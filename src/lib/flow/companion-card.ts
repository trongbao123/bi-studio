import type { CardView, FlowData } from "./model";
import type { VideoMeta } from "@/db/schema";

const COMPANION_STATES = {
  queued: ["wait", "Chờ tạo Short"], preparing: ["run", "Đang chuẩn bị Short"],
  held: ["error", "QC giữ lại"], reconcile: ["error", "Cần đối chiếu lượt đăng"], published: ["done", "Đã lên lịch Shorts"],
} as const;

export function companionCard(video: FlowData["video"], batch: NonNullable<VideoMeta["companionShort"]>): CardView {
  const clips = batch.clips ?? [];
  const [state, subtitle] = COMPANION_STATES[batch.status];
  const completed = clips.filter((clip) => clip.status === "published").length;
  const links = clips.flatMap((clip, index) => {
    const label = `Short ${index + 1} · ${clip.title}`;
    if (clip.youtubeId) return [{ label, href: `https://youtu.be/${clip.youtubeId}` }];
    if (clip.assetId) return [{ label: `Bản dựng · ${label}`, href: `/api/videos/${video.id}/short-${index + 1}.mp4?v=${clip.assetId}` }];
    return [];
  });
  return { id: "short", title: "Shorts", ai: null, state, subtitle, links, chips: [],
    metrics: clips.length ? [`${completed}/${clips.length} Short đã lên lịch`] : [],
    warning: batch.error ?? clips.find((clip) => clip.error)?.error,
  };
}

