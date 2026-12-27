"use client";

import { ChevronsLeft, ChevronsRight, Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { CELL_LABEL, PROGRESS_COPY } from "./constants/render-progress.constant";
import { SectionCellState } from "./enums/SectionCellState.enum";
import { startPlayback } from "./media-state";
import { positionText } from "./render-progress-format";
import type { SectionCell } from "./render-progress-view";
import { keepSectionSelection, latestViewableSection } from "./section-selection";

const ICON_SIZE = 18;

const LEGEND: readonly SectionCellState[] = [
  SectionCellState.Viewable, SectionCellState.Done, SectionCellState.Run, SectionCellState.Error, SectionCellState.Todo,
];

function SectionLegend({ cells }: Readonly<{ cells: SectionCell[] }>) {
  return (
    <div className="wbp-strip-head">
      <h2>{`${cells.length} đoạn`}</h2>
      {LEGEND.map((state) => {
        const count = cells.filter((cell) => cell.state === state).length;

        return count > 0 && <span key={state} className="wbp-key"><i className={`wbp-is-${state}`} />{`${CELL_LABEL[state]}: ${count}`}</span>;
      })}
    </div>
  );
}

/**
 * Trình phát đoạn xem trước và lưới đoạn; làm mới trang không đổi đoạn đang phát.
 *
 * @param props - Các ô đoạn mới nhất.
 * @returns Trình phát có điều khiển và lưới bấm được.
 */
export function SectionViewer({ cells }: Readonly<{ cells: SectionCell[] }>) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [selection, setSelection] = useState(() => keepSectionSelection({ cells, current: null, hasInteracted: false, isPlaying: false }));
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shouldAutoPlay, setShouldAutoPlay] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const attachVideo = useCallback((video: HTMLVideoElement | null) => {
    videoRef.current = video;
    const hasMetadata = video !== null && video.readyState >= HTMLMediaElement.HAVE_METADATA;
    if (hasMetadata) setLength(video.duration);
    const failedBeforeHydration = video !== null && video.error !== null;
    if (failedBeforeHydration) setFailedUrl(video.getAttribute("src"));
  }, []);
  const kept = keepSectionSelection({ cells, current: selection, hasInteracted, isPlaying });
  if (kept?.url !== selection?.url) setSelection(kept);

  const latest = latestViewableSection(cells);
  const viewable = cells.filter((cell) => cell.url !== null);
  const selected = cells.find((cell) => cell.index === selection?.index);
  const position = viewable.findIndex((cell) => cell.index === selection?.index);
  const latestCell = cells.find((cell) => cell.index === latest);

  const choose = (cell: SectionCell | undefined) => {
    if (!cell?.url) return;

    setSelection({ index: cell.index, url: cell.url });
    setHasInteracted(true);
    setIsPlaying(false);
    setShouldAutoPlay(true);
  };
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      const url = selection?.url ?? null;
      void startPlayback(video).then((started) => {
        if (!started) setFailedUrl(url);
      });

      return;
    }
    video.pause();
  };
  const seek = (seconds: number) => {
    setTime(seconds);
    setHasInteracted(true);
    if (videoRef.current) videoRef.current.currentTime = seconds;
  };
  const start = selected?.start ?? null;
  const end = selected?.end ?? null;
  const range = start !== null && end !== null ? ` · phút ${positionText(start)} đến ${positionText(end)}` : "";
  const isLatest = latest !== null && selection?.index === latest;
  const freshness = isLatest ? ` · ${PROGRESS_COPY.justDone}` : "";

  return (
    <>
      <div className="wbp-player">
        <div className="wbp-frame">
          {selection ? (
            <>
              <video
                key={selection.url} ref={attachVideo} src={selection.url} autoPlay={shouldAutoPlay} muted={isMuted} preload="metadata" playsInline
                onClick={togglePlay}
                onError={() => setFailedUrl(selection.url)}
                onPlay={() => { setIsPlaying(true); setHasInteracted(true); setFailedUrl(null); }}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onLoadStart={() => { setTime(0); setLength(0); }}
                onLoadedMetadata={(event) => setLength(event.currentTarget.duration)}
                onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
              >
                <track kind="captions" />
              </video>
              <span className="wbp-tag">{`Đoạn ${selection.index + 1}${freshness}${range}`}</span>
              <span className="wbp-tag wbp-tag-right">{PROGRESS_COPY.lowQuality}</span>
              {failedUrl === selection.url && <p className="wbp-broken" role="alert">{PROGRESS_COPY.playFailed}</p>}
            </>
          ) : <p className="wbp-blank">{PROGRESS_COPY.noClipYet}</p>}
        </div>
        <div className="wbp-ctl">
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn trước" disabled={position <= 0} onClick={() => choose(viewable[position - 1])}><ChevronsLeft size={ICON_SIZE} aria-hidden="true" /></button>
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label={isPlaying ? "Tạm dừng" : "Phát"} disabled={!selection} onClick={togglePlay}>
            {isPlaying ? <Pause size={ICON_SIZE} aria-hidden="true" /> : <Play size={ICON_SIZE} aria-hidden="true" />}
          </button>
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn sau" disabled={position < 0 || position >= viewable.length - 1} onClick={() => choose(viewable[position + 1])}><ChevronsRight size={ICON_SIZE} aria-hidden="true" /></button>
          <span className="wbp-time">{`${positionText(time)} / ${positionText(length)}`}</span>
          <input type="range" className="wbp-scrub" aria-label="Vị trí trong đoạn" min={0} max={length || 1} step="any" value={time} disabled={!selection} onChange={(event) => seek(Number(event.target.value))} />
          <button type="button" className="wb-btn" disabled={latest === null} onClick={() => choose(latestCell)}>{PROGRESS_COPY.latest}</button>
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label={isMuted ? "Bật tiếng" : "Tắt tiếng"} onClick={() => setIsMuted((muted) => !muted)}>
            {isMuted ? <VolumeX size={ICON_SIZE} aria-hidden="true" /> : <Volume2 size={ICON_SIZE} aria-hidden="true" />}
          </button>
          <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Toàn màn hình" disabled={!selection} onClick={() => void videoRef.current?.requestFullscreen()}><Maximize size={ICON_SIZE} aria-hidden="true" /></button>
        </div>
      </div>
      {cells.length > 0 && <div className="wbp-strip">
        <SectionLegend cells={cells} />
        <div className="wbp-cells">
          {cells.map((cell) => (
            <button
              key={cell.index} type="button" className={`wbp-cell wbp-is-${cell.state}`} disabled={cell.url === null}
              aria-pressed={cell.index === selection?.index} aria-label={`Đoạn ${cell.index + 1}: ${CELL_LABEL[cell.state]}`} onClick={() => choose(cell)}
            >
              {cell.state === SectionCellState.Error ? `${cell.index + 1}!` : cell.index + 1}
            </button>
          ))}
        </div>
      </div>}
    </>
  );
}
