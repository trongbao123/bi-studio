"use client";

import { useState, type PointerEvent, type RefObject } from "react";
import { ChevronsLeft, ChevronsRight, Maximize, Pause, Play, TriangleAlert, Video, Volume2, VolumeX } from "lucide-react";
import { mediaClock } from "@/lib/radio-editor/timeline";
import { StageKind } from "./enums/StageKind.enum";
import { describeStage, markerPercent, scrubPercent, playSegmentAvailability, stageTag } from "./stage-model";
import type { PlayerSource } from "./player-source";
import type { WorkbenchSegment } from "./workbench-tracks";

/** Cỡ biểu tượng trên điều khiển, pixel. */
const ICON_SIZE = 16;

/** Bước của thanh âm lượng, 0–1. */
const VOLUME_STEP = 0.05;

/** Cỡ biểu tượng lớn của khung trống, pixel. */
const BIG_ICON_SIZE = 28;

/** Các sự kiện của thẻ video mà hook phát cần. */
export interface StageMediaEvents {
  /** Media nạp xong thông tin. */
  onLoadedMetadata?: () => void;
  /** Bắt đầu phát. */
  onPlay?: () => void;
  /** Dừng phát. */
  onPause?: () => void;
  /** Đồng hồ media nhích. */
  onTimeUpdate?: () => void;
}

/** Dữ liệu và việc của trình phát. */
export interface WorkbenchStageProps {
  /** Nguồn phát, null khi chưa có bản dựng. */
  player: PlayerSource | null;
  /** Lý do chưa có video, lấy từ hộp Việc. */
  emptyText: string;
  /** Ref của thẻ video, hook phát giữ. */
  mediaRef: RefObject<HTMLVideoElement | null>;
  /** Sự kiện của thẻ video. */
  mediaEvents: StageMediaEvents;
  /** Giây hiện tại. */
  time: number;
  /** Tổng thời lượng, giây. */
  duration: number;
  /** Media đang phát. */
  isPlaying: boolean;
  /** Lời báo khi không phát được. */
  message: string;
  /** Đoạn đang chọn. */
  segment: WorkbenchSegment | undefined;
  /** Tua tới một giây. */
  onSeek: (seconds: number) => void;
  /** Sang đoạn trước (-1) hoặc sau (1). */
  onStep: (direction: -1 | 1) => void;
  /** Phát hoặc dừng. */
  onTogglePlay: () => void;
  /** Phát từ đầu đoạn đang chọn. */
  onPlaySegment: () => void;
}

/**
 * Nội dung khung 16:9: video, hoặc khung sọc khi chưa có / không mở được.
 *
 * @param props - Nguồn phát, ref, sự kiện, trạng thái và nhãn đoạn.
 * @returns Khung hình.
 */
function StageFrame({ props, onFailed }: { props: WorkbenchStageProps; onFailed: () => void }) {
  const { player, mediaRef, mediaEvents, segment, onTogglePlay } = props;
  const state = describeStage({ hasPlayer: player !== null, hasFailed: false, emptyText: props.emptyText });
  const tag = stageTag(segment);
  const isEmpty = state.kind === StageKind.Empty;

  return (
    <div className="wb-frame">
      {player && <video ref={mediaRef} data-qc-player="" className="wb-video" preload="metadata" poster={player.poster} src={player.src} onError={onFailed} onClick={onTogglePlay} {...mediaEvents} />}
      {tag && <span className="wb-tag">{tag}</span>}
      {isEmpty && (
        <div className="wb-blank"><div className="wb-blank-box"><Video size={BIG_ICON_SIZE} aria-hidden="true" /><b>{state.title}</b><span>{state.hint}</span></div></div>
      )}
    </div>
  );
}

/**
 * Khung báo không mở được video, thay cho khung phát.
 *
 * @param props - Tiêu đề và hướng dẫn.
 * @returns Khung báo lỗi.
 */
function StageFailure({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="wb-frame">
      <div className="wb-blank"><div className="wb-blank-box"><TriangleAlert size={BIG_ICON_SIZE} aria-hidden="true" /><b>{title}</b><span>{hint}</span></div></div>
    </div>
  );
}

/**
 * Thanh tua có vạch đỏ QC: bấm hoặc kéo để tua, bấm vạch để nhảy tới mốc.
 *
 * @param props - Nguồn phát, thời gian, thời lượng và việc tua.
 * @returns Thanh tua.
 */
function Scrubber({ player, time, duration, onSeek }: Pick<WorkbenchStageProps, "player" | "time" | "duration" | "onSeek">) {
  const filled = scrubPercent({ time, duration });
  const seekAt = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
    onSeek(Math.min(Math.max(ratio, 0), 1) * duration);
  };

  return (
    <div
      className="wb-scrub" role="slider" aria-label="Vị trí phát" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)} tabIndex={-1}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); seekAt(event); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seekAt(event); }}
    >
      <i style={{ width: `${filled}%` }} />
      <b style={{ left: `${filled}%` }} />
      {player?.markers.map((marker) => (
        <button key={marker.at} type="button" className="wb-qcm" aria-label={`Nhảy tới ${marker.time}: ${marker.note}`} title={`${marker.time} — ${marker.note}`}
          style={{ left: `${markerPercent({ at: marker.at, duration })}%` }} onPointerDown={(event) => event.stopPropagation()} onClick={() => onSeek(marker.at)} />
      ))}
    </div>
  );
}

/**
 * Âm lượng, tắt tiếng và toàn màn hình của thẻ video.
 *
 * @param props - Ref của thẻ video.
 * @returns Cụm nút và thanh âm lượng.
 */
function SoundControls({ mediaRef }: { mediaRef: RefObject<HTMLVideoElement | null> }) {
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const toggleMute = () => {
    const media = mediaRef.current;
    if (media) media.muted = !isMuted;
    setIsMuted(!isMuted);
  };
  const changeVolume = (value: number) => {
    const media = mediaRef.current;
    if (media) media.volume = value;
    setVolume(value);
  };
  const enterFullscreen = () => void mediaRef.current?.parentElement?.requestFullscreen?.();

  return (
    <>
      <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label={isMuted ? "Bật tiếng" : "Tắt tiếng"} onClick={toggleMute}>
        {isMuted ? <VolumeX size={ICON_SIZE} aria-hidden="true" /> : <Volume2 size={ICON_SIZE} aria-hidden="true" />}
      </button>
      <input type="range" className="wb-volume" aria-label="Âm lượng" min={0} max={1} step={VOLUME_STEP} value={volume} onChange={(event) => changeVolume(Number(event.target.value))} />
      <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Toàn màn hình" onClick={enterFullscreen}><Maximize size={ICON_SIZE} aria-hidden="true" /></button>
    </>
  );
}

/**
 * Trình phát 16:9 và thanh điều khiển: đoạn trước/sau, phát/dừng, đồng hồ, thanh tua và Phát đoạn này.
 *
 * @param props - Dữ liệu và việc của trình phát.
 * @returns Khung phát và thanh điều khiển 44px.
 */
export function WorkbenchStage(props: WorkbenchStageProps) {
  const { player, time, duration, isPlaying, message, segment, onSeek, onStep, onTogglePlay, onPlaySegment, emptyText } = props;
  const [hasFailed, setHasFailed] = useState(false);
  const state = describeStage({ hasPlayer: player !== null, hasFailed, emptyText });
  const hasVideo = player !== null && !hasFailed;
  const hasTimecode = segment?.hasTimecode ?? false;
  const availability = playSegmentAvailability({ hasVideo, hasTimecode });
  const isFailed = state.kind === StageKind.Failed;

  return (
    <>
      <div className="wb-stage">
        {isFailed ? <StageFailure title={state.title} hint={state.hint} /> : <StageFrame props={props} onFailed={() => setHasFailed(true)} />}
      </div>
      <div className="wb-ctl">
        <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn trước" onClick={() => onStep(-1)}><ChevronsLeft size={ICON_SIZE} aria-hidden="true" /></button>
        <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label={isPlaying ? "Dừng" : "Phát"} disabled={state.kind !== StageKind.Playing} onClick={onTogglePlay}>
          {isPlaying ? <Pause size={ICON_SIZE} aria-hidden="true" /> : <Play size={ICON_SIZE} aria-hidden="true" />}
        </button>
        <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn sau" onClick={() => onStep(1)}><ChevronsRight size={ICON_SIZE} aria-hidden="true" /></button>
        <span className="wb-time">{mediaClock(time)} / {mediaClock(duration)}</span>
        <Scrubber player={player} time={time} duration={duration} onSeek={onSeek} />
        <button type="button" className="wb-btn" disabled={!availability.isEnabled} title={availability.reason ?? undefined} onClick={onPlaySegment}>Phát đoạn này</button>
        <SoundControls mediaRef={props.mediaRef} />
        {message && <span className="wb-ctl-note" role="alert">{message}</span>}
      </div>
    </>
  );
}
