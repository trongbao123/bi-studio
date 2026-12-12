"use client";

import { ChevronDown, Wrench } from "lucide-react";
import type { FlowData } from "@/lib/flow/model";
import { availableVideoTools, scoreVerdict } from "@/lib/flow/video-tools";
import { Chip } from "@/components/ui/chip";
import type { VideoScores } from "./video-overview";
import { VideoToolButtons } from "./video-tools";

const SCORE_MAX = 100;

const INLINE_ICON_SIZE = 16;

function ScoreChip({ label, value, passScore }: { label: string; value: number | null; passScore: number | null }) {
  if (value === null) return null;
  const verdict = scoreVerdict(value, passScore);
  return <Chip tone={verdict === "none" ? "idle" : verdict}>{label} {Math.round(value)}/{SCORE_MAX}{verdict === "ok" && " · Đạt"}{verdict === "bad" && " · Chưa đạt"}</Chip>;
}

/** Thanh trên desktop: hai điểm + menu "Công cụ" (chấm QC lại, dựng lại, thumbnail, tiêu đề, bỏ khoá). */
export function DesktopTools({ data, scores }: { data: FlowData; scores: VideoScores }) {
  const { video, series } = data;
  const tools = availableVideoTools({
    status: video.status, uploadStatus: video.uploadStatus, youtubeVideoId: video.youtubeVideoId,
    slimRewriting: Boolean(video.meta?.slimRewriting), life: series.narratorKind === "life",
  });
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 max-lg:hidden">
        <ScoreChip label="QC" value={scores.qc} passScore={scores.qcPass} />
        <ScoreChip label="Kịch bản" value={scores.doctor} passScore={scores.doctorPass} />
      </div>
      <details className="group relative shrink-0 max-lg:hidden">
        <summary className="btn-secondary inline-flex cursor-pointer list-none items-center gap-2 whitespace-nowrap">
          <Wrench size={INLINE_ICON_SIZE} aria-hidden="true" /> Công cụ <ChevronDown size={INLINE_ICON_SIZE} className="transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="glass-strong absolute right-0 top-full z-50 mt-2 w-[26rem] rounded-2xl p-3">
          <VideoToolButtons videoId={video.id} tools={tools} />
        </div>
      </details>
    </>
  );
}
