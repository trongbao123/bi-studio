"use client";

import { useActionState } from "react";
import { decideMusicTrackAction } from "./actions";

type Props = { channel: string; id: string; mode: "pending" | "approved" };

const BUTTON_SIZE = "min-h-14 w-full !text-lg";

/** Bài chờ duyệt: Duyệt + Bỏ qua, hai nút to cạnh nhau. Bài đã duyệt: chỉ Bỏ duyệt (gỡ bài rè khỏi thư viện mà không cần SQL tay). */
export function DecideForm({ channel, id, mode }: Props) {
  const [state, formAction, pending] = useActionState(decideMusicTrackAction, {});
  const isPendingTrack = mode === "pending";
  return (
    <form action={formAction} aria-busy={pending} className="space-y-2">
      <input type="hidden" name="channel" value={channel} />
      <input type="hidden" name="id" value={id} />
      <div className={isPendingTrack ? "grid grid-cols-2 gap-2" : "grid grid-cols-1 gap-2"}>
        {isPendingTrack && (
          <button type="submit" name="status" value="approved" disabled={pending} className={`btn-primary ${BUTTON_SIZE}`}>
            {pending ? "Đang lưu…" : "Duyệt"}
          </button>
        )}
        <button type="submit" name="status" value="rejected" disabled={pending} className={`btn-secondary ${BUTTON_SIZE}`}>
          {isPendingTrack ? "Bỏ qua" : "Bỏ duyệt"}
        </button>
      </div>
      {!pending && state.error && (
        <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-base text-rose-200">
          {state.error}
        </p>
      )}
      {!pending && state.ok && <p role="status" className="text-base text-emerald-200">{state.ok}</p>}
    </form>
  );
}
