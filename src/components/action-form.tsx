"use client";

import { useActionState, type ReactNode } from "react";
import type { ActionState } from "@/app/actions";

type Props = {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  submitLabel: string;
  pendingLabel?: string;
  variant?: "primary" | "secondary";
  className?: string;
  /** Lớp thêm cho nút gửi (vd cao ≥48px, rộng hết hàng trên điện thoại). */
  buttonClassName?: string;
  children?: ReactNode;
  /** Hỏi lại trước khi gửi; trả false thì không gửi. */
  confirmSubmit?: () => boolean;
};

/**
 * Form gọi server action, hiện trạng thái chờ và kết quả. Việc gọi AI có thể mất 1–3 phút.
 * @param props - action, chữ nút và câu hỏi xác nhận tuỳ chọn
 * @returns form
 */
export function ActionForm({ action, submitLabel, pendingLabel, variant = "primary", className, buttonClassName = "", confirmSubmit, children }: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className={className}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} onClick={(event) => { if (confirmSubmit && !confirmSubmit()) event.preventDefault(); }} className={`${variant === "primary" ? "btn-primary" : "btn-secondary"} ${buttonClassName}`}>
          {pending ? (pendingLabel ?? "Đang xử lý…") : submitLabel}
        </button>
        {!pending && state.error && (
          <span role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-sm text-rose-200">
            {state.error}
          </span>
        )}
        {!pending && state.ok && (
          <span role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-sm text-emerald-200">
            {state.ok}
          </span>
        )}
      </div>
    </form>
  );
}
