"use client";

import { useActionState } from "react";
import { decideMusicTrackAction } from "./actions";

type Props = { channel: string; id: string; mode: "pending" | "approved" };

/** Bài chờ duyệt: Duyệt + Bỏ qua. Bài đã duyệt: chỉ Bỏ duyệt (gỡ bài rè khỏi thư viện mà không cần SQL tay). */
export function DecideForm({ channel, id, mode }: Props) {
  const [state, formAction, pending] = useActionState(decideMusicTrackAction, {});
  const isPendingTrack = mode === "pending";
  return (
    <form action={formAction} aria-busy={pending} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="channel" value={channel} />
      <input type="hidden" name="id" value={id} />
      {isPendingTrack && (
        <button type="submit" name="status" value="approved" disabled={pending} className="btn-primary">
          {pending ? "Đang lưu…" : "Duyệt"}
        </button>
      )}
      <button type="submit" name="status" value="rejected" disabled={pending} className="btn-secondary">
        {isPendingTrack ? "Bỏ qua" : "Bỏ duyệt"}
      </button>
      {!pending && state.error && (
        <span role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-sm text-rose-200">
          {state.error}
        </span>
      )}
    </form>
  );
}
