"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { approveVideo, returnVideo } from "@/app/studio/actions";
import type { VideoWithQc } from "@/lib/crew/queries";
import { FootballDiscardConfirm } from "@/components/football-discard";
import { DISCARD_LABEL } from "@/lib/football/constants/review.constant";
import { isFootballStory } from "@/lib/football/football-story";

type ReviewContext = { projectTitle: string; channelLabel: string; waiting: boolean };

/** Submit owner decisions against the exact export shown in the row. */
export function ApprovalRow({ video, context }: { video: VideoWithQc; context?: ReviewContext }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState>({});
  const [showReturnForm, setShowReturnForm] = useState(false);
  const discards = isFootballStory({ channel: video.channel });
  const returnLabel = discards ? DISCARD_LABEL : "Trả về";
  const showsDiscard = showReturnForm && discards;
  const showsNoteForm = showReturnForm && !discards;
  const discard = (note: string) => startTransition(async () => setResult(await returnVideo(video.id, note, video.assetId)));

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        <p className="flex items-baseline gap-2">
          <Link href={`/videos/${video.id}`} className="truncate font-medium hover:text-gold hover:underline">{video.title}</Link>
          <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${context?.waiting === false ? "bg-white/5 text-muted" : "bg-amber-500/15 text-amber-300"}`}>
            {context?.waiting === false ? "Đang giữ" : "Chờ duyệt"}
          </span>
        </p>
        <p className="truncate text-xs text-muted">
          {[context?.projectTitle ?? video.channel, video.score !== null && video.score !== undefined ? `điểm ${video.score}` : null].filter(Boolean).join(" · ")}
        </p>
        {context && video.error && <p title={video.error} className="line-clamp-1 break-all text-xs text-muted">{video.error}</p>}
      </div>
      <span className="flex shrink-0 flex-wrap gap-2">
        {context && video.assetId && <a href={`/api/videos/${video.id}/long.mp4?v=${video.assetId}`} className="btn-secondary !px-3 !py-1.5 text-xs">Xem bản xuất</a>}
        <button type="button" disabled={pending || !video.assetId} onClick={() => startTransition(async () => {
          setResult(await approveVideo({ videoId: video.id, reviewedAssetId: video.assetId, reviewedThumbnailId: video.thumbnailId }));
        })} className="btn-primary !px-3 !py-1.5 text-xs">
          Duyệt đăng
        </button>
        <button type="button" disabled={pending} aria-expanded={showReturnForm}
          onClick={() => setShowReturnForm(!showReturnForm)} className="btn-secondary !px-3 !py-1.5 text-xs">
          {returnLabel}
        </button>
      </span>
      {showsDiscard && <FootballDiscardConfirm pending={pending} onCancel={() => setShowReturnForm(false)} onConfirm={discard} />}
      {showsNoteForm && (
        <form className="flex w-full flex-wrap gap-2" action={(form) => {
          const note = String(form.get("note") ?? "");
          startTransition(async () => setResult(await returnVideo(video.id, note, video.assetId)));
        }}>
          <input type="text" name="note" aria-label="Lý do trả lại" placeholder="Lý do trả lại" required disabled={pending} />
          <button type="submit" className="btn-secondary" disabled={pending}>Gửi ghi chú</button>
        </form>
      )}
      {result.ok && <p role="status" className="w-full text-sm">{result.ok}</p>}
      {result.error && <p role="alert" className="w-full text-sm">{result.error}</p>}
    </li>
  );
}
