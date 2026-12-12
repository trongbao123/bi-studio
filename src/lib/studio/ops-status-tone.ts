import type { Video } from "@/db/schema";

/** Badge trạng thái dùng chung cho các trang vận hành: một kiểu, màu theo mức độ. */
export const BADGE_BASE = "rounded-full px-2.5 py-1 text-sm font-semibold whitespace-nowrap";
export const TONE_ERROR = "bg-red-500/15 text-red-300";
export const TONE_WAIT = "bg-amber-500/15 text-amber-300";
export const TONE_RUN = "bg-cyan-500/15 text-cyan-300";
export const TONE_DONE = "bg-emerald-500/10 text-emerald-300";
export const TONE_NEUTRAL = "bg-white/5 text-muted";

const VIDEO_STATUS_TONE: Record<Video["status"], string> = {
  queued: TONE_NEUTRAL,
  rendering: TONE_RUN,
  ready: TONE_DONE,
  failed: TONE_ERROR,
  published: TONE_DONE,
  awaiting_approval: TONE_WAIT,
  held: TONE_WAIT,
};

export function videoStatusTone(status: Video["status"]) {
  return `${BADGE_BASE} ${VIDEO_STATUS_TONE[status]}`;
}
