"use client";

import { ChevronDown, Wrench } from "lucide-react";
import type { FlowData } from "@/lib/flow/model";
import { availableVideoTools, passVerdictView } from "@/lib/flow/video-tools";
import type { StatusView } from "@/lib/settings-status";
import { Chip } from "@/components/ui/chip";
import type { VideoScores } from "./video-overview";
import { VideoToolButtons } from "./video-tools";

const SCORE_MAX = 100;

const INLINE_ICON_SIZE = 16;

function ScoreChip({ label, value, verdict }: { label: string; value: number | null; verdict: StatusView | null }) {
  if (value === null) return null;
  return <Chip tone={verdict?.tone ?? "idle"}>{label} {Math.round(value)}/{SCORE_MAX}{verdict && ` · ${verdict.label}`}</Chip>;
}

/** Thanh trên desktop: hai điểm + menu "Công cụ" (chấm QC lại, dựng lại nếu chưa có nút Render lại, thumbnail, tiêu đề). */
export function DesktopTools({ data, scores, rerenderButtonShown }: { data: FlowData; scores: VideoScores; rerenderButtonShown: boolean }) {
  const { video, series } = data;
  const slimRewriting = Boolean(video.meta?.slimRewriting);
  const allTools = availableVideoTools({
    hasExport: Boolean(video.files["long.mp4"]),
    status: video.status, uploadStatus: video.uploadStatus, youtubeVideoId: video.youtubeVideoId,
    slimRewriting, life: series.narratorKind === "life",
    genre: series.genre, channel: data.youtube.channelKey,
  });
  const tools = allTools.filter((tool) => !(rerenderButtonShown && tool === "rerender"));
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 max-lg:hidden">
        <ScoreChip label="QC" value={scores.qc} verdict={passVerdictView(scores.qc, scores.qcPass)} />
        <ScoreChip label="Kịch bản" value={scores.doctor} verdict={scores.doctorVerdict} />
      </div>
      <details className="group relative shrink-0 max-lg:hidden">
        <summary className="btn-secondary inline-flex cursor-pointer list-none items-center gap-2 whitespace-nowrap">
          <Wrench size={INLINE_ICON_SIZE} aria-hidden="true" /> Công cụ <ChevronDown size={INLINE_ICON_SIZE} className="transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="glass-strong absolute right-0 top-full z-50 mt-2 w-[26rem] rounded-2xl p-3">
          <VideoToolButtons videoId={video.id} tools={tools} locked={Boolean(video.meta?.slimRewriting)} />
        </div>
      </details>
    </>
  );
}
