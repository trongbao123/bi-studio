"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { approveVideo, returnVideo } from "@/app/studio/actions";
import type { VideoWithQc } from "@/lib/crew/queries";

type ReviewContext = { projectTitle: string; channelLabel: string; waiting: boolean };

/** Submit owner decisions against the exact export shown in the row. */
export function ApprovalRow({ video, context }: { video: VideoWithQc; context?: ReviewContext }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState>({});
  const [showReturnForm, setShowReturnForm] = useState(false);

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <span className="min-w-0">
        <Link href={`/videos/${video.id}`} className="font-medium hover:text-gold hover:underline">
          {video.title}
        </Link>
        <span className="ml-2 text-xs text-muted">
          {context?.channelLabel ?? video.channel} · điểm {video.score ?? "chưa chấm được"}
        </span>
      </span>
      <span className="flex flex-wrap gap-2">
        {context && video.assetId && <a href={`/api/videos/${video.id}/long.mp4?v=${video.assetId}`} className="btn-secondary !px-3 !py-1.5 text-xs">Xem bản xuất</a>}
        <button type="button" disabled={pending || !video.assetId} onClick={() => startTransition(async () => {
          setResult(await approveVideo(video.id, video.assetId));
        })} className="btn-primary !px-3 !py-1.5 text-xs">
          Duyệt đăng
        </button>
        <button type="button" disabled={pending} aria-expanded={showReturnForm}
          onClick={() => setShowReturnForm(!showReturnForm)} className="btn-secondary !px-3 !py-1.5 text-xs">
          Trả về
        </button>
      </span>
      {context && <p className="w-full text-xs text-muted">{context.projectTitle} · {context.waiting ? "Chờ duyệt" : "Đang giữ lại"}</p>}
      {context && video.error && <p className="line-clamp-3 w-full whitespace-pre-wrap break-words text-xs text-muted">{video.error}</p>}
      {showReturnForm && (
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
