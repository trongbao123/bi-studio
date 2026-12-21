"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, Image as ImageIcon, Mic, Music, Pause, Play } from "lucide-react";
import { mediaClock } from "@/lib/radio-editor/timeline";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { NARRATOR_DEFAULT_LABEL, NO_AUDIO_INFO_TEXT, NO_PORTRAITS_TEXT } from "./constants/workbench.constant";
import { sceneProgressText } from "./stage-model";
import type { WorkbenchSegment } from "./workbench-tracks";

/** Cỡ biểu tượng ở đầu mỗi mục, pixel. */
const ICON_SIZE = 16;

/** Cỡ biểu tượng trên nút nghe, pixel. */
const PLAY_ICON_SIZE = 14;

/** Dữ liệu cột tài nguyên bên trái. */
export interface ResourcePaneProps {
  /** Tên chương: "Chương N · tên". */
  chapterTitle: string;
  /** Đích mở chương. */
  chapterHref: string;
  /** Đường nghe bản thu giọng, null khi chưa có. */
  narrationUrl: string | null;
  /** Nhãn người kể. */
  narratorLabel: string;
  /** Các đoạn. */
  segments: readonly WorkbenchSegment[];
  /** Số câu phụ đề theo thời gian. */
  cueCount: number;
  /** Số từ của kịch bản. */
  wordCount: number;
  /** Tổng thời lượng, giây. */
  duration: number;
  /** Tên các bản nhạc. */
  music: readonly string[];
  /** Video có ảnh nhân vật riêng. */
  hasPortraits: boolean;
  /** Đoạn đang chọn. */
  selectedSegment: number | undefined;
  /** Chọn một đoạn. */
  onSelect: (segmentIndex: number) => void;
}

/**
 * Định dạng số nguyên có dấu chấm ngăn nghìn.
 *
 * @param value - Số nguyên không âm.
 * @returns Ví dụ `17.018`.
 */
function formatCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/gu, ".");
}

/**
 * Mục Giọng: nhãn người kể, thời lượng và nút nghe bản thu.
 *
 * @param props - Đường nghe, nhãn và thời lượng.
 * @returns Mục Giọng.
 */
function VoiceSection({ narrationUrl, narratorLabel, duration }: Pick<ResourcePaneProps, "narrationUrl" | "narratorLabel" | "duration">) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) void audio.play();
    else audio.pause();
  };

  return (
    <div className="wb-res">
      <div className="wb-res-h"><Mic size={ICON_SIZE} aria-hidden="true" />Giọng</div>
      {narrationUrl ? (
        <div className="wb-rowc">
          <button type="button" className="wb-play" aria-label="Nghe bản thu" onClick={toggle}>{isPlaying ? <Pause size={PLAY_ICON_SIZE} aria-hidden="true" /> : <Play size={PLAY_ICON_SIZE} aria-hidden="true" />}</button>
          <div className="wb-grow"><div>{narratorLabel}</div><div className="wb-t3">{mediaClock(duration)}</div></div>
          <audio ref={audioRef} src={narrationUrl} preload="none" onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} onEnded={() => setIsPlaying(false)} />
        </div>
      ) : (
        <div className="wb-empty">Chưa có bản thu. Giọng người kể hiện ở đây khi máy đọc xong.</div>
      )}
    </div>
  );
}

/**
 * Chấm màu ở góc ảnh cảnh: cam khi cần đọc lại, xanh khi đang dựng.
 *
 * @param segment - Đoạn.
 * @returns Lớp CSS của chấm, null khi không cần chấm.
 */
function thumbMark(segment: WorkbenchSegment): string | null {
  if (segment.needsTts) return "wb-warn";
  if (segment.state === SegmentState.Run) return "wb-run";

  return null;
}

/**
 * Lưới ảnh cảnh: poster thật hoặc khung hình cắt từ ảnh lưới; bấm để chọn đoạn.
 *
 * @param props - Các đoạn, đoạn đang chọn và việc chọn.
 * @returns Lưới ảnh.
 */
function SceneGrid({ segments, selectedSegment, onSelect }: Pick<ResourcePaneProps, "segments" | "selectedSegment" | "onSelect">) {
  return (
    <div className="wb-grid">
      {segments.map((segment) => {
        const isWait = segment.state === SegmentState.Wait;
        const hasPicture = segment.posterUrl !== null;
        const style = hasPicture ? { backgroundImage: `url(${segment.posterUrl})` } : segment.frame;
        const mark = thumbMark(segment);

        return (
          <button key={segment.index} type="button" data-thumb={segment.index} aria-pressed={segment.index === selectedSegment} aria-label={`Đoạn ${segment.index + 1}: ${segment.label}`} title={`${segment.index + 1}. ${segment.label}`}
            className={`wb-th${isWait && !hasPicture ? " wb-wait" : ""}`} style={style} onClick={() => onSelect(segment.index)}>
            {mark && <i className={`wb-dot ${mark}`} />}
            <span>{segment.index + 1}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Cột tài nguyên 264px: Kịch bản, Giọng, Ảnh cảnh và Nhạc của video.
 *
 * @param props - Dữ liệu tài nguyên và việc chọn đoạn.
 * @returns Cột trái.
 */
export function ResourcePane(props: ResourcePaneProps) {
  const { chapterTitle, chapterHref, segments, cueCount, wordCount, duration, music, hasPortraits, selectedSegment, onSelect } = props;
  const progress = sceneProgressText(segments);
  const hint = segments.length > 0 ? "Bấm ảnh để chọn đoạn." : "Chưa có ảnh cảnh.";
  const portraitNote = hasPortraits ? "" : ` ${NO_PORTRAITS_TEXT}`;
  const scriptFacts = cueCount > 0 ? `${formatCount(cueCount)} câu · ${formatCount(wordCount)} từ` : "Chưa có câu nào";

  return (
    <aside className="wb-pane wb-left" aria-label="Tài nguyên">
      <div className="wb-pane-h"><span className="wb-t1">Tài nguyên</span><span className="wb-t3">{segments.length > 0 ? `${segments.length} đoạn` : ""}</span></div>
      <div className="wb-res">
        <div className="wb-res-h"><BookOpen size={ICON_SIZE} aria-hidden="true" />Kịch bản<Link className="wb-lnk" href={chapterHref}>Mở chương</Link></div>
        <div>{chapterTitle}</div>
        <div className="wb-t3">{scriptFacts}</div>
      </div>
      <VoiceSection narrationUrl={props.narrationUrl} narratorLabel={props.narratorLabel || NARRATOR_DEFAULT_LABEL} duration={duration} />
      <div className="wb-res wb-res-tight">
        <div className="wb-res-h"><ImageIcon size={ICON_SIZE} aria-hidden="true" />Ảnh cảnh<span className="wb-t3 wb-push">{progress}</span></div>
        <div className="wb-t3">{`${hint}${portraitNote}`}</div>
      </div>
      <div className="wb-scroll"><SceneGrid segments={segments} selectedSegment={selectedSegment} onSelect={onSelect} /></div>
      <div className="wb-res wb-res-last">
        <div className="wb-res-h"><Music size={ICON_SIZE} aria-hidden="true" />Nhạc<span className="wb-t3 wb-push">{music.length > 0 ? `${music.length} bản` : ""}</span></div>
        {music.length > 0 ? <div className="wb-t3 wb-one">{music.join(", ")}</div> : <div className="wb-empty">{NO_AUDIO_INFO_TEXT}.</div>}
      </div>
    </aside>
  );
}
