"use client";

import { useEffect, useRef } from "react";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import type { TimelineCell } from "@/lib/storyboard/storyboard.types";
import { CELL_HEIGHT_PX, CELL_WIDTH_PX, NO_SEGMENTS_TEXT, RULER_EVERY_CELLS } from "./constants/timeline.constant";
import { buildFrameStyle, formatClock, hasTimecode, type TimelineSprite } from "./timeline-data";

/** Kiểu nền ô theo trạng thái khi chưa có khung hình thật. */
const CELL_BASE_CLASS: Record<SegmentState, string> = {
  [SegmentState.Done]: "bg-ok-bg",
  [SegmentState.Run]: "bg-panel-2",
  [SegmentState.Wait]: "bg-[repeating-linear-gradient(45deg,#1a1c28_0_6px,#232640_6px_12px)]",
};

/** Vòng viền ô theo trạng thái. */
const CELL_RING_CLASS: Record<SegmentState, string> = {
  [SegmentState.Done]: "",
  [SegmentState.Run]: "ring-2 ring-accent",
  [SegmentState.Wait]: "",
};

/** Vòng viền ô đang được chọn, thắng viền trạng thái. */
const SELECTED_RING_CLASS = "ring-2 ring-white";

/** Chữ trạng thái để đọc cho người dùng đọc màn hình. */
const STATE_TEXT: Record<SegmentState, string> = {
  [SegmentState.Done]: "đã xong",
  [SegmentState.Run]: "đang làm",
  [SegmentState.Wait]: "chưa tới",
};

/** Chú thích màu ô, chỉ hiện các trạng thái đang có trên dải. */
const LEGEND = [
  { state: SegmentState.Done, text: "Đã xong", className: "" },
  { state: SegmentState.Run, text: "Đang làm (viền tím)", className: "text-accent" },
  { state: SegmentState.Wait, text: "Chưa tới (sọc)", className: "" },
];

/** Chữ trạng thái của ô sọc khi video đã dựng xong nhưng chưa có ảnh lưới. */
const FRAMES_MISSING_TEXT = "chưa có khung hình";

/** Chú thích của ô sọc khi video đã dựng xong nhưng chưa có ảnh lưới. */
const FRAMES_MISSING_LEGEND = "Chưa có khung hình (sọc)";

/** Props của dải đoạn. */
interface TimelineStripProps {
  /** Các ô theo thứ tự thời gian. */
  cells: TimelineCell[];
  /** Ảnh lưới, null khi chưa có khung hình thật. */
  sprite: TimelineSprite | null;
  /** Video đã dựng xong nhưng chưa có khung hình: ô sọc không phải "chưa tới". */
  isFramesMissing: boolean;
  /** Số thứ tự đoạn đang được chọn. */
  selected: number | null;
  /** Đã có ghi chú ở các đoạn này, để đánh dấu chấm trên ô. */
  notedSegments: number[];
  /** Gọi khi chọn một đoạn. */
  onSelect: (segmentIndex: number) => void;
}

/**
 * Dải ô đoạn theo thời gian: ô xong hiện khung hình, ô đang làm viền tím, ô chưa tới sọc; cuộn ngang khi nhiều đoạn.
 *
 * @param props - các ô, ảnh lưới, ô đang chọn
 * @returns dải đoạn, hoặc câu giải thích khi chưa có đoạn nào
 */
export function TimelineStrip({ cells, sprite, isFramesMissing, selected, notedSegments, onSelect }: TimelineStripProps) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = scroller.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    target?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [selected]);

  if (cells.length === 0) {
    return <p className="rounded-2xl border border-dashed border-border-strong bg-panel p-5 text-base text-muted">{NO_SEGMENTS_TEXT}</p>;
  }

  const legendEntries = isFramesMissing ? LEGEND.map((entry) => (entry.state === SegmentState.Wait ? { ...entry, text: FRAMES_MISSING_LEGEND } : entry)) : LEGEND;
  const legend = legendEntries.filter((entry) => cells.some((cell) => cell.state === entry.state));

  return (
    <section aria-label="Dải đoạn theo thời gian" className="space-y-2">
      <div ref={scroller} className="flex gap-0.5 overflow-x-auto pb-2">
        {cells.map((cell) => {
          const isSelected = cell.i === selected;
          const frameStyle = buildFrameStyle(cell, sprite);
          const ring = isSelected ? SELECTED_RING_CLASS : CELL_RING_CLASS[cell.state];
          const stateText = isFramesMissing && cell.state === SegmentState.Wait ? FRAMES_MISSING_TEXT : STATE_TEXT[cell.state];
          const clock = hasTimecode(cell) && cell.i % RULER_EVERY_CELLS === 0 ? formatClock(cell.start) : "";

          return (
            <div key={cell.i} className="shrink-0 space-y-1" style={{ width: CELL_WIDTH_PX }}>
              <span className="block h-4 text-xs tabular-nums text-muted">{clock}</span>
              <button type="button" onClick={() => onSelect(cell.i)} aria-pressed={isSelected} data-state={cell.state} aria-label={`Đoạn ${cell.i + 1}, ${stateText}`}
                style={{ height: CELL_HEIGHT_PX, ...frameStyle }}
                className={`relative block w-full rounded bg-cover ${frameStyle ? "" : CELL_BASE_CLASS[cell.state]} ${ring}`}>
                <span className="absolute bottom-0.5 left-1 rounded bg-black/60 px-1 text-[11px] tabular-nums text-white">{cell.i + 1}</span>
                {notedSegments.includes(cell.i) && <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-gold" />}
              </button>
            </div>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-4 text-sm text-muted">
        {legend.map((entry) => <li key={entry.state} className={entry.className}>{entry.text}</li>)}
      </ul>
    </section>
  );
}
