"use client";

import { useState, useTransition } from "react";
import { setSeriesAutoPausedAction } from "@/app/series/pause-actions";
import type { OwnerFeedbackResult } from "@/app/chapters/[id]/feedback-actions";

/** Let an owner set automatic writing without opening series settings. */
export function SeriesPauseControl({ seriesId, autopilot }: { seriesId: number; autopilot: boolean }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<OwnerFeedbackResult | null>(null);

  return <div className="flex flex-wrap items-center gap-2 p-2">
    <span className={autopilot ? "chip chip-ok" : "chip chip-warn"}>{autopilot ? "Tự viết đang bật" : "Đang tạm dừng"}</span>
    <button className="btn-secondary" title={autopilot ? "dừng viết, render và lịch tự động" : undefined} disabled={pending} onClick={() => startTransition(async () => {
      setResult(await setSeriesAutoPausedAction({ seriesId, paused: autopilot }));
    })}>{autopilot ? "Tạm dừng kênh" : "Cho chạy lại"}</button>
    {result && <p role={result.ok ? "status" : "alert"} className="w-full text-sm">{result.message}</p>}
  </div>;
}
