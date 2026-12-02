"use client";

import { CircleHelp, Pause, Play } from "lucide-react";
import { useId, useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { setStudioAiPauseAction } from "@/app/studio/pause-actions";

/** Điều phối AI trên mọi kênh từ trạng thái đã lưu của Studio. */
export function StudioPauseControl({ paused }: { paused: boolean }) {
  const scopeId = useId();
  const [feedback, setFeedback] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();
  const ControlIcon = paused ? Play : Pause;
  const actionLabel = paused ? "Tiếp tục AI" : "Tạm dừng AI";

  function changePauseState() {
    startTransition(async () => {
      setFeedback({});
      try {
        setFeedback(await setStudioAiPauseAction(!paused));
      } catch {
        setFeedback({ error: "Mất kết nối khi cập nhật AI. Vui lòng tải lại trang." });
      }
    });
  }

  return (
    <section aria-label="Điều phối AI" className="relative flex flex-wrap items-center justify-end gap-2 text-xs">
      <span className="flex items-center gap-2 text-zinc-300">
        <span aria-hidden="true" className={`size-1.5 rounded-full ${paused ? "bg-amber-400" : "bg-emerald-400"}`} />
        {paused ? "AI tạm dừng" : "AI được phép chạy"}
      </span>
      <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-zinc-700 px-3 font-medium text-zinc-100 hover:bg-zinc-800"
        aria-describedby={scopeId} aria-busy={pending} disabled={pending} onClick={changePauseState}>
        <ControlIcon className="size-3.5" aria-hidden="true" />{pending ? "Đang lưu…" : actionLabel}
      </button>
      <details className="relative">
        <summary aria-label="Phạm vi tạm dừng AI" className="grid size-8 cursor-pointer list-none place-items-center rounded text-zinc-400 hover:text-white"><CircleHelp size={15} /></summary>
        <p id={scopeId} className="absolute right-0 top-full z-30 w-60 rounded-lg border border-zinc-700 bg-zinc-900 p-3 leading-relaxed text-zinc-200 shadow-xl">Tất cả kênh. Worker dùng bản mới sẽ chờ trước lượt gọi AI tiếp theo. Lượt đã gửi vẫn chạy và không được hoàn phí.</p>
      </details>
      {feedback.error && <p role="alert" className="mt-2 text-xs text-danger">{feedback.error}</p>}
      {feedback.ok && !pending && <p role="status" className="mt-2 text-xs text-muted">{feedback.ok}</p>}
    </section>
  );
}
