"use client";

import { useActionState } from "react";
import { decideMusicTrackAction } from "./actions";

type Props = { channel: string; id: string };

/** Hai nút Duyệt / Bỏ qua của một bài chờ duyệt; khoá cả hai trong lúc lưu và báo lỗi tại chỗ. */
export function DecideForm({ channel, id }: Props) {
  const [state, formAction, pending] = useActionState(decideMusicTrackAction, {});
  return (
    <form action={formAction} aria-busy={pending} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="channel" value={channel} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" name="status" value="approved" disabled={pending} className="btn-primary">
        {pending ? "Đang lưu…" : "Duyệt"}
      </button>
      <button type="submit" name="status" value="rejected" disabled={pending} className="btn-secondary">
        Bỏ qua
      </button>
      {!pending && state.error && (
        <span role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-sm text-rose-200">
          {state.error}
        </span>
      )}
    </form>
  );
}
