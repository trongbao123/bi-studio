"use client";

import { useEffect, useRef, useState } from "react";
import { readExportWaveform } from "@/lib/crew/editor-media";

const PERCENT_SCALE = 100;

type WaveformProps = { url: string; bodyOffset: number; seconds: number };
type WaveformState =
  | { status: "idle" | "loading" }
  | { status: "ready"; peaks: number[] }
  | { status: "unavailable"; reason: string };

/** Measure the committed export on request, without automatically downloading the video twice. */
export function EditorWaveform({ url, bodyOffset, seconds }: WaveformProps) {
  const [waveform, setWaveform] = useState<WaveformState>({ status: "idle" });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function loadWaveform() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setWaveform({ status: "loading" });
    try {
      const peaks = await readExportWaveform({ url, bodyOffset, seconds, signal: controller.signal });
      if (!controller.signal.aborted) setWaveform({ status: "ready", peaks });
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error instanceof Error && /quá lớn|quá dài|không có mẫu/.test(error.message)
        ? error.message : "Trình duyệt không đọc được âm thanh của tệp này.";
      setWaveform({ status: "unavailable", reason });
    }
  }

  if (waveform.status === "ready") return (
    <div role="img" aria-label="Dạng sóng đo từ âm thanh bản xuất" className="relative flex h-10 items-center gap-px overflow-hidden rounded bg-purple-950/40 px-1">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-purple-300/30" />
      {waveform.peaks.map((peak, index) => <span key={index} className="flex-1 bg-purple-300/80" style={{ height: `${peak * PERCENT_SCALE}%` }} />)}
    </div>
  );

  return (
    <div className="flex min-h-10 flex-wrap items-center gap-2 rounded bg-white/5 px-2 py-1 text-xs">
      {waveform.status === "idle" && <button type="button" className="text-gold underline" onClick={() => void loadWaveform()}>Đo dạng sóng bản xuất</button>}
      {waveform.status === "loading" && <span role="status">Đang đọc âm thanh…</span>}
      {waveform.status === "unavailable" && <span role="status" className="text-muted">{waveform.reason}</span>}
    </div>
  );
}
