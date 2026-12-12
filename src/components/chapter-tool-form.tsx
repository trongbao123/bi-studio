"use client";

import { ExternalLink } from "lucide-react";
import { useActionState } from "react";
import type { ActionState } from "@/app/actions";

const LINK_ICON_SIZE = 14;

type Props = {
  action: (state: ActionState) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  hint: string;
  /** Câu hỏi xác nhận trước khi gửi lệnh. */
  confirmText: string;
  /** Việc làm mất dữ liệu cũ: nút đỏ. */
  destructive?: boolean;
  disabledReason?: string;
  /** Trang Actions của workflow dựng — chỉ có khi cấu hình GH_REPO. */
  actionsUrl: string | null;
};

/** Nút công cụ chạy lệnh pipeline từ web: hỏi xác nhận, gửi lệnh, báo đã gửi kèm liên kết GitHub Actions. */
export function ChapterToolForm({ action, label, pendingLabel, hint, confirmText, destructive = false, disabledReason, actionsUrl }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <button
        type="submit"
        disabled={pending || Boolean(disabledReason)}
        onClick={(event) => { if (!window.confirm(confirmText)) event.preventDefault(); }}
        className={`${destructive ? "btn-secondary !border-rose-400/40 !text-rose-200" : "btn-secondary"} min-h-12 w-full !text-base`}
      >
        {pending ? pendingLabel : label}
      </button>
      <p className={`text-sm ${destructive ? "text-rose-200/80" : "text-muted"}`}>{disabledReason ?? hint}</p>
      {!pending && state.error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{state.error}</p>}
      {!pending && state.ok && (
        <p role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">
          {state.ok}
          {actionsUrl && <a href={actionsUrl} target="_blank" rel="noreferrer" className="mt-1 flex min-h-11 items-center gap-1 font-medium underline">Xem lượt chạy trên GitHub Actions <ExternalLink size={LINK_ICON_SIZE} aria-hidden="true" /></a>}
        </p>
      )}
    </form>
  );
}
