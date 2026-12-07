"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

/** Đoạn của một cảnh, tính theo thời gian của file video (đã cộng bodyOffset). */
type Segment = { shotId: string; from: number; to: number };
type ScenePlayback = { src: string; openId: string | null; toggle: (shotId: string) => void };

const PlaybackContext = createContext<ScenePlayback | null>(null);

function usePlayback() {
  const playback = useContext(PlaybackContext);
  if (!playback) throw new Error("Thiếu ScenePlayer bao ngoài.");
  return playback;
}

/** Giữ bản xuất và cảnh đang mở; mỗi lúc chỉ mở một cảnh để không tải nhiều luồng video. */
export function ScenePlayer({ src, children }: { src: string; children: React.ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const playback = useMemo(() => ({
    src, openId, toggle: (shotId: string) => setOpenId((prev) => (prev === shotId ? null : shotId)),
  }), [src, openId]);
  return <PlaybackContext.Provider value={playback}>{children}</PlaybackContext.Provider>;
}

/** Nút ▶ của một cảnh; cảnh đang mở thì thành ⏸ (bấm lại để đóng). */
export function PlaySceneButton({ shotId, from, to }: Segment) {
  const { openId, toggle } = usePlayback();
  const open = openId === shotId;
  return (
    <button type="button" onClick={() => toggle(shotId)} aria-expanded={open}
      aria-label={open ? `Đóng video cảnh ${shotId}` : `Xem video cảnh ${shotId}`}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs tabular-nums ${open ? "bg-accent-2/20 text-cyan-200" : "text-cyan-300 hover:bg-white/5"}`}>
      {open ? <Pause className="size-3" aria-hidden="true" /> : <Play className="size-3" aria-hidden="true" />}
      {(to - from).toFixed(1)}s
    </button>
  );
}

/**
 * Một dòng của ma trận; cảnh đang mở thì chèn ngay dưới nó một dòng chứa video ĐÚNG đoạn của cảnh
 * (tự phát từ đầu cảnh, tự dừng ở cuối cảnh) kèm toàn văn lời đọc.
 */
export function SceneRow({ shotId, from, to, narration, colSpan, children }: Segment & { narration: string; colSpan: number; children: React.ReactNode }) {
  const { openId } = usePlayback();
  const open = openId === shotId;
  return (
    <>
      <tr className={`border-t border-border ${open ? "bg-accent-2/[.06]" : ""}`}>{children}</tr>
      {open && (
        <tr className="bg-black/30">
          <td colSpan={colSpan} className="p-3">
            <div className="flex flex-col gap-3 text-left md:flex-row">
              <SceneClip from={from} to={to} />
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <p className="text-xs text-muted">{shotId} · {from.toFixed(1)}–{to.toFixed(1)}s trong bản xuất</p>
                <p className="leading-relaxed">{narration || "Cảnh không có lời đọc."}</p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Video của đúng một cảnh: nhảy tới `from`, phát, dừng ở `to`; nút xem lại phát lại đúng đoạn đó. */
function SceneClip({ from, to }: { from: number; to: number }) {
  const { src } = usePlayback();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ended, setEnded] = useState(false);

  const replay = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = from;
    setEnded(false);
    void video.play().catch(() => undefined);
  };

  // Mở cảnh là nhảy ngay tới đầu cảnh (không đợi metadata) — onLoadedMetadata đặt lại lần nữa khi file về.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = from;
    void video.play().catch(() => undefined);
  }, [from]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onTime = () => {
      if (video.currentTime < to) return;
      video.pause();
      setEnded(true);
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [to]);

  return (
    <div className="relative w-full max-w-[560px] shrink-0">
      {/* Media fragment #t=from,to: trình duyệt tải và hiện đúng khung đầu cảnh ngay cả trước khi phát. */}
      <video ref={videoRef} src={`${src}#t=${from.toFixed(2)},${to.toFixed(2)}`} autoPlay controls playsInline
        onLoadedMetadata={(event) => { event.currentTarget.currentTime = from; }}
        className="aspect-video w-full rounded bg-black">
        <track kind="captions" />
      </video>
      {ended && (
        <button type="button" onClick={replay} className="btn-secondary absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 !px-3 !py-1.5 text-sm">
          <RotateCcw className="size-4" aria-hidden="true" /> Xem lại cảnh
        </button>
      )}
    </div>
  );
}
