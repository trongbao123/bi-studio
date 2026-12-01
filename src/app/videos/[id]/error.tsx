"use client";

import { useEffect } from "react";

/** Lỗi ở màn Studio của một video: giữ nguyên khung app, cho thử lại và để lại digest để tra log server. */
export default function VideoError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[videos/[id]]", error.digest ?? "(không digest)", error);
  }, [error]);
  return (
    <div className="card space-y-3">
      <h1 className="text-lg font-bold text-accent">Không mở được video này</h1>
      <p className="text-sm">{error.message || "Lỗi không rõ."}</p>
      {error.digest && <p className="font-mono text-xs text-muted">Mã lỗi: {error.digest}</p>}
      <button type="button" onClick={reset} className="btn-secondary">
        Thử lại
      </button>
    </div>
  );
}
