"use client";

import { Pause, Play } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/** Đoạn đang phát, tính theo thời gian của file video (đã cộng bodyOffset). */
type Segment = { shotId: string; from: number; to: number };
type ScenePlayback = { current: Segment | null; play: (segment: Segment) => void; stop: () => void };

const PlaybackContext = createContext<ScenePlayback | null>(null);

function usePlayback() {
  const playback = useContext(PlaybackContext);
  if (!playback) throw new Error("Thiếu ScenePlayer bao ngoài.");
  return playback;
}

/**
 * Một player chung dính đầu trang cho ma trận phân cảnh: bấm ▶ ở dòng nào thì phát đúng đoạn của cảnh đó
 * trong bản xuất rồi tự dừng ở cuối cảnh. Một thẻ video cho cả trăm cảnh — không tải trăm luồng.
 */
export function ScenePlayer({ src, children }: { src: string; children: React.ReactNode }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState<Segment | null>(null);

  const play = useCallback((segment: Segment) => {
    const video = videoRef.current;
    if (!video) return;
    setCurrent(segment);
    video.currentTime = segment.from;
    void video.play().catch(() => undefined);
  }, []);
  const stop = useCallback(() => {
    videoRef.current?.pause();
    setCurrent(null);
  }, []);

  // Tới cuối cảnh thì dừng — người duyệt xem từng cảnh một, không trôi sang cảnh sau.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !current) return;
    const onTime = () => { if (video.currentTime >= current.to) { video.pause(); setCurrent(null); } };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [current]);

  const playback = useMemo(() => ({ current, play, stop }), [current, play, stop]);
  return (
    <PlaybackContext.Provider value={playback}>
      <div className="sticky top-[calc(var(--bar-h,56px)+8px)] z-20 mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-[#0b0c12]/95 p-2 backdrop-blur">
        <video ref={videoRef} src={src} preload="metadata" controls className="aspect-video w-full max-w-[480px] rounded bg-black">
          <track kind="captions" />
        </video>
        <p className="pb-1 text-xs text-muted">
          {current ? <>Đang phát <b className="text-foreground">{current.shotId}</b> · {current.from.toFixed(1)}–{current.to.toFixed(1)}s</> : "Bấm ▶ ở một cảnh để xem đúng đoạn video của cảnh đó."}
        </p>
      </div>
      {children}
    </PlaybackContext.Provider>
  );
}

/** Nút ▶ của một cảnh; đang phát cảnh này thì thành ⏸. */
export function PlaySceneButton({ shotId, from, to }: Segment) {
  const { current, play, stop } = usePlayback();
  const playing = current?.shotId === shotId;
  return (
    <button type="button" onClick={() => (playing ? stop() : play({ shotId, from, to }))}
      aria-label={playing ? `Dừng cảnh ${shotId}` : `Phát cảnh ${shotId}`}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs tabular-nums ${playing ? "bg-accent-2/20 text-cyan-200" : "text-cyan-300 hover:bg-white/5"}`}>
      {playing ? <Pause className="size-3" aria-hidden="true" /> : <Play className="size-3" aria-hidden="true" />}
      {(to - from).toFixed(1)}s
    </button>
  );
}
