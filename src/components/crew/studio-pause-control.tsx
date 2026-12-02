"use client";

import { Pause, Play } from "lucide-react";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { setStudioAiPauseAction } from "@/app/studio/pause-actions";

/** Điều phối AI trên mọi kênh từ trạng thái đã lưu của Studio. */
export function StudioPauseControl({ paused }: { paused: boolean }) {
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
    <section aria-label="Điều phối AI" className="min-w-0 rounded-xl border border-border bg-surface-1 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56 space-y-1">
          <p className="text-sm font-medium">
            {paused ? "AI đang tạm dừng" : "AI được phép chạy"}
            <span className="ml-2 text-xs font-normal text-muted">Tất cả kênh</span>
          </p>
          <p id="studio-ai-pause-scope" className="text-xs leading-relaxed text-muted">
            Job chạy phiên bản mới sẽ chờ trước lần gọi AI kế tiếp. Những lượt gọi đã bắt đầu vẫn tiếp tục và không được hoàn phí.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary shrink-0"
          aria-describedby="studio-ai-pause-scope"
          aria-busy={pending}
          disabled={pending}
          onClick={changePauseState}
        >
          <ControlIcon className="size-4" aria-hidden="true" />
          {pending ? "Đang lưu…" : actionLabel}
        </button>
      </div>
      {feedback.error && <p role="alert" className="mt-2 text-xs text-danger">{feedback.error}</p>}
      {feedback.ok && !pending && <p role="status" className="mt-2 text-xs text-muted">{feedback.ok}</p>}
    </section>
  );
}
