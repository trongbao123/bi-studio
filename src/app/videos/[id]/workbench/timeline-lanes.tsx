"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Eye, EyeOff, Film, Mic, Music, Type, type LucideIcon } from "lucide-react";
import { EditorWaveform } from "@/components/crew/editor-waveform";
import { mediaClock } from "@/lib/radio-editor/timeline";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import {
  DEFAULT_VIEW_WIDTH_PX, FRAMES_MISSING_TEXT, LANE_LABELS, NARRATOR_TEXT, NO_AUDIO_INFO_TEXT, NO_RECORDING_TEXT, NO_SEGMENTS_LABEL, RETELL_BLOCK_TEXT, WAVEFORM_TOO_LONG_TEXT,
} from "./constants/workbench.constant";
import { TimelineKeyAction } from "./enums/TimelineKeyAction.enum";
import { TimelineLane } from "./enums/TimelineLane.enum";
import { blockDurationText, indexByIndex, isNarrowBlock, laneBlocks, rulerTicks, zoomKeepingNeedle, zoomLevelsWith, type LaneBlock } from "./lane-layout";
import { OverviewMap } from "./overview-map";
import { canMeasureWaveform, followScrollLeft, steppedScale, timeAtPointer, timelineKeyAction } from "./timeline-model";
import { TimelineToolbar } from "./timeline-toolbar";
import type { WorkbenchCue, WorkbenchEffect, WorkbenchSegment, WorkbenchTracks } from "./workbench-tracks";

/** Bề rộng nhỏ nhất của một ô khung hình trong filmstrip, pixel; dùng để tính số ô cần vẽ. */
const FILM_TILE_MIN_PX = 88;

/** Số ô khung hình tối đa trên một khối, để khối rất dài không sinh quá nhiều node. */
const MAX_FILM_TILES = 80;

/** Phần cửa sổ nhìn được vẽ thêm mỗi bên để cuộn nhanh không lộ khoảng trống. */
const OVERSCAN_RATIO = 0.2;

/** Cỡ biểu tượng ở đầu làn, pixel. */
const LANE_ICON_SIZE = 16;

/** Biểu tượng và nhãn từng làn. */
const LANES: { lane: TimelineLane; label: string; icon: LucideIcon }[] = [
  { lane: TimelineLane.Scene, label: LANE_LABELS.scene, icon: Film },
  { lane: TimelineLane.Voice, label: LANE_LABELS.voice, icon: Mic },
  { lane: TimelineLane.Script, label: LANE_LABELS.script, icon: Type },
  { lane: TimelineLane.Music, label: LANE_LABELS.music, icon: Music },
];

/** Dữ liệu và việc của timeline. */
export interface TimelineLanesProps {
  /** Mô hình bốn làn. */
  tracks: WorkbenchTracks;
  /** Đoạn đang chọn. */
  selectedSegment: number | undefined;
  /** Câu đang chọn rõ trên URL. */
  selectedCue: number | undefined;
  /** Các đoạn đã có ghi chú, chấm vàng trên làn Cảnh. */
  notedSegments: readonly number[];
  /** Pixel mỗi giây. */
  scale: number;
  /** Mức thu phóng tự tính, được thêm vào bộ mức. */
  automaticScale: number;
  /** Giây hiện tại của kim. */
  time: number;
  /** Media đang phát. */
  isPlaying: boolean;
  /** Có bản thu để hiện làn Giọng. */
  hasAudio: boolean;
  /** Đường tải bản dài để đo dạng sóng, null khi không có. */
  waveformUrl: string | null;
  /** Ref của kim phát, hook phát ghi `transform` mỗi khung hình. */
  needleRef: RefObject<HTMLDivElement | null>;
  /** Đổi mức thu phóng. */
  onScale: (scale: number) => void;
  /** Tua kim tới một giây. */
  onSeek: (seconds: number) => void;
  /** Chọn đoạn (và câu); nơi gọi tua kim tới đó. */
  onSelect: (segmentIndex: number, cueIndex?: number) => void;
  /** Sang đoạn trước (-1) hoặc sau (1). */
  onStep: (direction: -1 | 1) => void;
  /** Phát hoặc dừng. */
  onTogglePlay: () => void;
}

/** Cửa sổ nhìn của các làn. */
interface LaneWindow {
  /** Pixel mỗi giây. */
  scale: number;
  /** Giây đầu cửa sổ (đã thêm phần vẽ dư). */
  viewStart: number;
  /** Giây cuối cửa sổ (đã thêm phần vẽ dư). */
  viewEnd: number;
}

/** Cuộn và bề rộng cửa sổ nhìn của timeline. */
interface WindowSource {
  /** Pixel mỗi giây. */
  scale: number;
  /** Vị trí cuộn ngang, pixel. */
  left: number;
  /** Bề rộng cửa sổ, pixel. */
  width: number;
}

/**
 * Đổi cuộn và bề rộng cửa sổ thành khoảng giây cần vẽ, có thêm phần dư hai bên.
 *
 * @param source - Mức thu phóng, cuộn và bề rộng.
 * @returns Cửa sổ nhìn tính bằng giây.
 */
function laneWindowOf({ scale, left, width }: WindowSource): LaneWindow {
  const overscan = (width / scale) * OVERSCAN_RATIO;
  const leftSeconds = left / scale;
  const viewStart = Math.max(0, leftSeconds - overscan);
  const viewEnd = (left + width) / scale + overscan;

  return { scale, viewStart, viewEnd };
}

/**
 * Theo dõi vị trí cuộn và bề rộng của vùng cuộn ngang.
 *
 * @returns Ref của vùng cuộn và cửa sổ nhìn hiện tại (pixel).
 */
function useLaneViewport() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: DEFAULT_VIEW_WIDTH_PX });

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;

    const measure = () => setView({ left: node.scrollLeft, width: node.clientWidth });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", measure, { passive: true });
    measure();

    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, []);

  return { scrollerRef, view };
}

/**
 * Dải khung hình lặp ngang cho đoạn chỉ có khung cắt từ ảnh lưới.
 *
 * @param props - Kiểu cắt khung hình và bề rộng khối.
 * @returns Các ô khung hình xếp ngang, đủ phủ khối.
 */
function FrameTiles({ frame, width }: { frame: CSSProperties; width: number }) {
  const count = Math.min(Math.ceil(width / FILM_TILE_MIN_PX), MAX_FILM_TILES);
  const tileKeys = Array.from({ length: count }, (_, position) => position);

  return <span className="wb-tiles" aria-hidden="true">{tileKeys.map((key) => <i key={key} className="wb-tile" style={frame} />)}</span>;
}

/**
 * Khối cảnh: ảnh thật (poster hoặc khung hình cắt từ ảnh lưới), số thứ tự, thời lượng và trạng thái.
 *
 * @param props - Khối đã định vị, đoạn, cờ thiếu khung hình và việc chọn.
 * @returns Nút chọn đoạn.
 */
function SceneBlock({ block, segment, isFramesMissing, isNoted, onSelect }: { block: LaneBlock; segment: WorkbenchSegment; isFramesMissing: boolean; isNoted: boolean; onSelect: (index: number) => void }) {
  const [isPosterBroken, setIsPosterBroken] = useState(false);
  const isRun = segment.state === SegmentState.Run;
  const isWait = segment.state === SegmentState.Wait;
  const hasPicture = segment.posterUrl !== null && !isPosterBroken;
  const hasFrame = hasPicture || segment.frame !== undefined;
  const isUnframed = isFramesMissing && !hasFrame;
  const statusText = isUnframed ? FRAMES_MISSING_TEXT : null;
  const classes = `wb-blk wb-sc${isNoted ? " wb-noted" : ""}${hasPicture ? " wb-film" : ""}${isRun ? " wb-run" : ""}${isWait || isUnframed ? " wb-wait" : ""}`;
  const filmstrip = hasPicture ? { backgroundImage: `url(${segment.posterUrl})` } : undefined;

  return (
    <button type="button" data-seg={segment.index} aria-pressed={block.selected} className={classes} style={{ left: block.left, width: block.width, ...filmstrip }} onClick={() => onSelect(segment.index)}>
      {hasPicture && <img alt="" hidden src={segment.posterUrl ?? undefined} onError={() => setIsPosterBroken(true)} />}
      {segment.frame && <FrameTiles frame={segment.frame} width={block.width} />}
      <span className="wb-lb">{segment.index + 1} · {segment.label}</span>
      {statusText && <span className="wb-st">{statusText}</span>}
      <span className="wb-du">{blockDurationText(segment.end - segment.start)}</span>
    </button>
  );
}

/**
 * Làn Cảnh: mỗi đoạn một khối, chỉ vẽ khối trong cửa sổ nhìn.
 *
 * @param props - Làn, cửa sổ nhìn, đoạn đang chọn và việc chọn.
 * @returns Hàng làn Cảnh.
 */
function SceneLane({ tracks, window: laneWindow, selectedSegment, noted, onSelect }: { tracks: WorkbenchTracks; window: LaneWindow; selectedSegment: number | undefined; noted: ReadonlySet<number>; onSelect: (index: number) => void }) {
  const segmentByIndex = useMemo(() => indexByIndex(tracks.segments), [tracks.segments]);
  const blocks = laneBlocks({ items: tracks.segments, ...laneWindow, selected: selectedSegment });

  if (tracks.segments.length === 0) return <div className="wb-ln"><span className="wb-empty-lane">{NO_SEGMENTS_LABEL}</span></div>;

  return (
    <div className="wb-ln">
      {blocks.map((block) => {
        const segment = segmentByIndex.get(Number(block.key));

        return segment && <SceneBlock key={block.key} block={block} segment={segment} isFramesMissing={tracks.isFramesMissing} isNoted={noted.has(segment.index)} onSelect={onSelect} />;
      })}
    </div>
  );
}

/**
 * Khối câu trên làn Giọng hoặc Kịch bản.
 *
 * @param props - Khối, câu, loại làn và việc chọn.
 * @returns Nút chọn câu.
 */
function CueBlock({ block, cue, lane, onSelect }: { block: LaneBlock; cue: WorkbenchCue; lane: TimelineLane; onSelect: (segmentIndex: number, cueIndex: number) => void }) {
  const isVoice = lane === TimelineLane.Voice;
  const classes = `wb-blk ${isVoice ? "wb-vo" : "wb-sr"}${cue.needsTts ? " wb-nt" : ""}`;
  const dataAttr = isVoice ? { "data-cue": cue.index } : { "data-script": cue.index };
  const isNarrow = isNarrowBlock(block.width);
  const scriptText = isNarrow ? cue.index + 1 : cue.text;

  return (
    <button type="button" {...dataAttr} aria-pressed={block.selected} title={cue.text} className={classes} style={{ left: block.left, width: block.width }} onClick={() => onSelect(cue.segmentIndex, cue.index)}>
      {isVoice ? <span>{cue.needsTts && !isNarrow ? RETELL_BLOCK_TEXT : cue.index + 1}</span> : scriptText}
      {isVoice && !isNarrow && <span className="wb-du">{blockDurationText(cue.end - cue.start)}</span>}
    </button>
  );
}

/** Khối cần vẽ cùng câu tương ứng. */
interface CueBlockSource {
  /** Khối đã định vị. */
  block: LaneBlock;
  /** Câu của khối, undefined khi bảng tra không có. */
  cue: WorkbenchCue | undefined;
  /** Làn đang vẽ. */
  lane: TimelineLane;
  /** Việc chọn câu. */
  onSelect: (segmentIndex: number, cueIndex: number) => void;
}

/**
 * Vẽ khối câu nếu tìm thấy câu.
 *
 * @param source - Khối, câu, làn và việc chọn.
 * @returns Khối câu, hoặc null khi không có câu.
 */
function renderCueBlock({ block, cue, lane, onSelect }: CueBlockSource) {
  if (!cue) return null;

  return <CueBlock key={block.key} block={block} cue={cue} lane={lane} onSelect={onSelect} />;
}

/**
 * Làn theo câu (Giọng hoặc Kịch bản).
 *
 * @param props - Làn, cửa sổ nhìn, câu đang chọn và việc chọn.
 * @returns Hàng làn.
 */
function CueLane({ tracks, lane, window: laneWindow, selectedCue, onSelect, children }: { tracks: WorkbenchTracks; lane: TimelineLane; window: LaneWindow; selectedCue: number | undefined; onSelect: (segmentIndex: number, cueIndex: number) => void; children?: React.ReactNode }) {
  const cueByIndex = useMemo(() => indexByIndex(tracks.cues), [tracks.cues]);
  const blocks = laneBlocks({ items: tracks.cues, ...laneWindow, selected: selectedCue });

  return (
    <div className="wb-ln">
      {children}
      {!children && blocks.map((block) => renderCueBlock({ block, cue: cueByIndex.get(Number(block.key)), lane, onSelect }))}
    </div>
  );
}

/**
 * Làn của video không có câu theo thời gian: một khối giọng liền hoặc chữ từng đoạn.
 *
 * @param props - Làn, có bản thu và việc chọn.
 * @returns Hàng làn.
 */
function SegmentTextLane({ tracks, lane, window: laneWindow, hasAudio, selectedSegment, onSelect }: { tracks: WorkbenchTracks; lane: TimelineLane; window: LaneWindow; hasAudio: boolean; selectedSegment: number | undefined; onSelect: (index: number) => void }) {
  const segmentByIndex = useMemo(() => indexByIndex(tracks.segments), [tracks.segments]);

  if (lane === TimelineLane.Voice) {
    const width = tracks.duration * laneWindow.scale;

    return <div className="wb-ln"><div className="wb-blk wb-vo" style={{ left: 0, width }}>{hasAudio ? NARRATOR_TEXT : NO_RECORDING_TEXT}</div></div>;
  }
  const blocks = laneBlocks({ items: tracks.segments, ...laneWindow, selected: selectedSegment });

  return (
    <div className="wb-ln">
      {blocks.map((block) => {
        const segment = segmentByIndex.get(Number(block.key));

        return segment && <button key={block.key} type="button" data-script-seg={segment.index} aria-pressed={block.selected} title={segment.label} className="wb-blk wb-sr" style={{ left: block.left, width: block.width }} onClick={() => onSelect(segment.index)}>{segment.label}</button>;
      })}
    </div>
  );
}

/**
 * Đổi tiếng động thành phần tử có khoảng thời gian để đặt lên làn.
 *
 * @param effect - Tiếng động ghi trong EDL.
 * @param index - Vị trí trong danh sách.
 * @returns Phần tử làn kèm loại tiếng động.
 */
function toEffectItem(effect: WorkbenchEffect, index: number) {
  return { index, start: effect.at, end: effect.at + effect.duration, type: effect.type };
}

/**
 * Làn Nhạc: tên các bản được ghi công cả video và chấm tiếng động.
 *
 * @param props - Làn và cửa sổ nhìn.
 * @returns Hàng làn.
 */
function MusicLane({ tracks, window: laneWindow }: { tracks: WorkbenchTracks; window: LaneWindow }) {
  const effects = useMemo(() => tracks.effects.map(toEffectItem), [tracks.effects]);
  const visible = laneBlocks({ items: effects, ...laneWindow, selected: undefined });
  const hasInfo = tracks.music.length > 0 || effects.length > 0;
  const text = tracks.music.join(" · ");

  return (
    <div className="wb-ln">
      <div className={`wb-blk wb-mu${hasInfo ? "" : " wb-none"}`} style={{ left: 0, right: 0 }}>{hasInfo ? text : NO_AUDIO_INFO_TEXT}</div>
      {visible.map((block) => <span key={block.key} className="wb-sfx" title={effects[Number(block.key)]?.type} style={{ left: block.left, width: block.width }} />)}
    </div>
  );
}

/**
 * Thước thời gian: bấm hoặc kéo để tua kim.
 *
 * @param props - Cửa sổ nhìn, thời lượng và việc tua.
 * @returns Thước.
 */
function Ruler({ window: laneWindow, duration, onSeek }: { window: LaneWindow; duration: number; onSeek: (seconds: number) => void }) {
  const ticks = rulerTicks({ viewStart: laneWindow.viewStart, viewEnd: laneWindow.viewEnd, scale: laneWindow.scale, duration });
  const seekAt = (event: PointerEvent<HTMLDivElement>) => {
    const laneLeft = event.currentTarget.getBoundingClientRect().left;
    onSeek(timeAtPointer({ pointerX: event.clientX, laneLeft, scale: laneWindow.scale }));
  };

  return (
    <div
      className="wb-ruler"
      role="presentation"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); seekAt(event); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seekAt(event); }}
    >
      {ticks.map(({ at, left }) => <span key={at} className="wb-tk" style={{ left }}><span className="wb-lb">{mediaClock(at)}</span></span>)}
    </div>
  );
}

/**
 * Cột nhãn bên trái: tên làn, mô tả ngắn và nút ẩn/hiện.
 *
 * @param props - Làn đang ẩn và việc ẩn/hiện.
 * @returns Cột nhãn.
 */
function LaneLabels({ hidden, onToggle }: { hidden: ReadonlySet<TimelineLane>; onToggle: (lane: TimelineLane) => void }) {
  return (
    <div className="wb-labels">
      <div className="wb-lh wb-lh-ruler" />
      {LANES.map(({ lane, label, icon: Icon }) => (
        <div key={lane} className="wb-lh" data-lane={lane}>
          <Icon size={LANE_ICON_SIZE} aria-hidden="true" />
          <span className="wb-nm">{label}</span>
          <button type="button" className="wb-eye" aria-pressed={hidden.has(lane)} aria-label={`Ẩn hoặc hiện làn ${label}`} onClick={() => onToggle(lane)}>
            {hidden.has(lane) ? <EyeOff size={LANE_ICON_SIZE} aria-hidden="true" /> : <Eye size={LANE_ICON_SIZE} aria-hidden="true" />}
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Điều khiển đo dạng sóng ở đầu làn Giọng: nút khi đủ ngắn, câu giải thích khi quá dài.
 *
 * @param props - Thời lượng, đường tải và cờ bật.
 * @returns Nút hoặc câu giải thích, null khi không có bản dài để đo.
 */
function WaveformControl({ duration, url, isOn, onToggle }: { duration: number; url: string | null; isOn: boolean; onToggle: () => void }) {
  if (url === null) return null;
  if (!canMeasureWaveform(duration)) return <span className="wb-t3">{WAVEFORM_TOO_LONG_TEXT}</span>;

  return <button type="button" className="wb-link" aria-pressed={isOn} onClick={onToggle}>Đo dạng sóng</button>;
}

/**
 * Cho biết phím thuộc về điều khiển đang lấy nét (ô nhập, hoặc nút bấm bằng Space), không phải của timeline.
 *
 * @param event - Sự kiện bàn phím.
 * @returns `true` khi timeline không được cướp phím.
 */
function isKeyForFocusedControl(event: KeyboardEvent<HTMLElement>): boolean {
  const { tagName } = event.target as HTMLElement;
  const isField = tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
  const isSpaceOnButton = tagName === "BUTTON" && event.key === " ";

  return isField || isSpaceOnButton;
}

/**
 * Timeline bốn làn Cảnh, Giọng, Kịch bản, Nhạc cùng thanh công cụ và thanh Toàn video.
 *
 * @remarks
 * Mọi làn dùng chung hệ toạ độ giây × `scale`; chỉ các khối trong cửa sổ nhìn được vẽ nên số node không phụ thuộc số câu.
 * Kim phát là một `div` mà hook phát ghi `transform`, không qua React mỗi khung hình.
 *
 * @param props - Dữ liệu và việc của timeline.
 * @returns Vùng timeline, nhận bàn phím ←/→ và Space khi đang lấy nét.
 */
export function TimelineLanes(props: TimelineLanesProps) {
  const { tracks, selectedSegment, selectedCue, notedSegments, scale, automaticScale, time, isPlaying, hasAudio, waveformUrl, needleRef, onScale, onSeek, onSelect, onStep, onTogglePlay } = props;
  const { scrollerRef, view } = useLaneViewport();
  const [hidden, setHidden] = useState<ReadonlySet<TimelineLane>>(new Set());
  const [isWaveformOn, setIsWaveformOn] = useState(false);
  const pendingScroll = useRef<number | null>(null);
  const laneWindow = laneWindowOf({ scale, left: view.left, width: view.width });
  const retellCues = useMemo(() => tracks.cues.filter((cue) => cue.needsTts), [tracks.cues]);
  const hasCues = tracks.cues.length > 0;
  const notedSet = useMemo(() => new Set(notedSegments), [notedSegments]);

  useLayoutEffect(() => {
    if (pendingScroll.current === null || !scrollerRef.current) return;

    scrollerRef.current.scrollLeft = pendingScroll.current;
    pendingScroll.current = null;
  }, [scale, scrollerRef]);

  useEffect(() => {
    const node = scrollerRef.current;
    if (!isPlaying || !node) return;

    const next = followScrollLeft({ needleX: time * scale, scrollLeft: node.scrollLeft, width: node.clientWidth });
    if (next !== null) node.scrollLeft = next;
  }, [isPlaying, time, scale, scrollerRef]);

  const zoom = (direction: -1 | 1) => {
    const next = steppedScale({ levels: zoomLevelsWith(automaticScale), scale, direction });
    if (next === scale) return;

    pendingScroll.current = zoomKeepingNeedle({ needle: time, oldScale: scale, newScale: next, scrollLeft: view.left, width: view.width });
    onScale(next);
  };
  const toggleLane = (lane: TimelineLane) => setHidden((current) => {
    const next = new Set(current);
    if (next.has(lane)) next.delete(lane);
    else next.add(lane);

    return next;
  });
  const scrollToTime = (seconds: number) => {
    const centered = seconds * scale - view.width / 2;
    if (scrollerRef.current) scrollerRef.current.scrollLeft = Math.max(0, centered);
  };
  const jumpToRetell = () => {
    const first = retellCues[0];
    if (first) onSelect(first.segmentIndex, first.index);
  };
  const runKeyAction = (event: KeyboardEvent<HTMLElement>) => {
    const action = timelineKeyAction(event.key);
    if (action === null || isKeyForFocusedControl(event)) return;

    event.preventDefault();
    if (action === TimelineKeyAction.TogglePlay) onTogglePlay();
    if (action === TimelineKeyAction.NextSegment) onStep(1);
    if (action === TimelineKeyAction.PreviousSegment) onStep(-1);
  };
  const laneClass = (lane: TimelineLane) => (hidden.has(lane) ? " wb-hid" : "");
  const selectedBlock = tracks.segments.find((segment) => segment.index === selectedSegment);

  return (
    <div className="wb-tl-inner" tabIndex={0} aria-label="Timeline" onKeyDown={runKeyAction}>
      <TimelineToolbar time={time} scale={scale} segmentCount={tracks.segments.length} duration={tracks.duration} retellCount={retellCues.length} onStep={onStep} onZoom={zoom} onJumpToRetell={jumpToRetell}>
        <WaveformControl duration={tracks.duration} url={waveformUrl} isOn={isWaveformOn} onToggle={() => setIsWaveformOn((on) => !on)} />
      </TimelineToolbar>
      <OverviewMap segments={tracks.segments} duration={tracks.duration} selectedSegment={selectedSegment} scrollLeft={view.left} width={view.width} scale={scale} onScrollToTime={scrollToTime} />
      <div className="wb-lanes">
        <LaneLabels hidden={hidden} onToggle={toggleLane} />
        <div className="wb-scroller" ref={scrollerRef}>
          <div className="wb-canvas" style={{ width: Math.max(view.width, tracks.duration * scale) }}>
            <Ruler window={laneWindow} duration={tracks.duration} onSeek={onSeek} />
            <div className={`wb-lane wb-lane-scene${laneClass(TimelineLane.Scene)}`}><SceneLane tracks={tracks} window={laneWindow} selectedSegment={selectedSegment} noted={notedSet} onSelect={onSelect} /></div>
            <div className={`wb-lane wb-lane-voice${laneClass(TimelineLane.Voice)}`}>
              {hasCues ? <CueLane tracks={tracks} lane={TimelineLane.Voice} window={laneWindow} selectedCue={selectedCue} onSelect={onSelect}>{isWaveformOn && waveformUrl && <EditorWaveform url={waveformUrl} bodyOffset={0} seconds={tracks.duration} />}</CueLane>
                : <SegmentTextLane tracks={tracks} lane={TimelineLane.Voice} window={laneWindow} hasAudio={hasAudio} selectedSegment={selectedSegment} onSelect={onSelect} />}
            </div>
            <div className={`wb-lane wb-lane-script${laneClass(TimelineLane.Script)}`}>
              {hasCues ? <CueLane tracks={tracks} lane={TimelineLane.Script} window={laneWindow} selectedCue={selectedCue} onSelect={onSelect} />
                : <SegmentTextLane tracks={tracks} lane={TimelineLane.Script} window={laneWindow} hasAudio={hasAudio} selectedSegment={selectedSegment} onSelect={onSelect} />}
            </div>
            <div className={`wb-lane wb-lane-music${laneClass(TimelineLane.Music)}`}><MusicLane tracks={tracks} window={laneWindow} /></div>
            {selectedBlock && <div className="wb-selband" style={{ left: selectedBlock.start * scale, width: (selectedBlock.end - selectedBlock.start) * scale }} />}
            <div ref={needleRef} className="wb-ph" aria-hidden="true" style={{ transform: `translateX(${time * scale}px)` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
