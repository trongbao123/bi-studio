"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { OwnerBoxView } from "../owner-box";
import { QcPlayer } from "../qc-player";
import type { OwnerBox, QcMarker } from "../video-detail";
import { SegmentPanel, playFromSegmentStart } from "./segment-panel";
import { StepStrip, type StripStep } from "./step-strip";
import { collectSegmentNotes, type TimelineModel } from "./timeline-data";
import { TimelineStrip } from "./timeline-strip";
import { useLiveProgress } from "./use-live-progress";

/** Bộ chọn thẻ video của trình phát. */
const PLAYER_SELECTOR = "[data-qc-player]";

/** Nguồn trình phát khi đã có bản dựng. */
export type PlayerSource = {
  /** Địa chỉ `long.mp4` kèm bản dựng. */
  src: string;
  /** Ảnh bìa, undefined khi chưa có. */
  poster: string | undefined;
  /** Vạch đỏ ở các cảnh máy QC chê. */
  markers: QcMarker[];
};

/** Props của trang dòng thời gian. */
export interface TimelineViewProps {
  /** Video đang xem. */
  videoId: number;
  /** Sáu bước của dải tiến độ. */
  steps: StripStep[];
  /** Dòng tiến độ của bước đang chạy. */
  runningLine: string | null;
  /** Tỉ lệ hoàn thành 0–1 của bước đang chạy. */
  runningFraction: number | null;
  /** Chu kỳ tự làm mới trang (mili giây); null khi video không còn đang dựng. */
  refreshMs: number | null;
  /** Các ô và ảnh lưới đã tính ở server. */
  model: TimelineModel;
  /** Trình phát, null khi chưa có bản dựng. */
  player: PlayerSource | null;
  /** Câu giải thích khi chưa có video để xem. */
  emptyPlayerText: string;
  /** Hộp Việc của bạn. */
  box: OwnerBox;
  /** Bản xuất đang duyệt (long.mp4), null khi chưa có. */
  assetId: number | null;
  /** Các khối phụ (QC, tiêu đề, công cụ) dựng ở server. */
  children?: ReactNode;
}

/**
 * Chỗ xem video: trình phát khi đã có bản dựng, ô chữ khi chưa.
 *
 * @param props - nguồn trình phát và câu giải thích
 * @returns trình phát hoặc ô chữ
 */
function PlayerArea({ player, emptyText }: { player: PlayerSource | null; emptyText: string }) {
  if (player) return <QcPlayer src={player.src} poster={player.poster} markers={player.markers} />;

  return (
    <div className="grid min-h-[240px] place-items-center rounded-2xl border border-dashed border-border-strong bg-panel p-6 text-center">
      <div className="space-y-2">
        <p className="text-[26px] font-bold">Chưa có video để xem</p>
        <p className="text-base text-muted">{emptyText}</p>
      </div>
    </div>
  );
}

/**
 * Chọn đoạn mở sẵn: đoạn đang làm, không có thì đoạn đầu.
 *
 * @param model - dữ liệu dải đoạn
 * @returns số thứ tự đoạn, null khi chưa có đoạn
 */
function pickDefaultSegment(model: TimelineModel): number | null {
  const running = model.cells.find((cell) => cell.state === SegmentState.Run);

  return running?.i ?? model.cells[0]?.i ?? null;
}

/**
 * Trang dòng thời gian của một video: dải sáu bước, trình phát, dải đoạn, đoạn đang chọn kèm ghi chú, hộp Việc của bạn.
 *
 * @param props - dữ liệu đã tính ở server
 * @returns trang
 */
export function TimelineView({ videoId, steps, runningLine, runningFraction, refreshMs, model, player, emptyPlayerText, box, assetId, children }: TimelineViewProps) {
  const [pickedSegment, setPickedSegment] = useState<number | null>(null);
  const [noteBySegment, setNoteBySegment] = useState<Record<number, string>>({});

  useLiveProgress(refreshMs);

  const selected = pickedSegment ?? pickDefaultSegment(model);
  const selectedCell = model.cells.find((cell) => cell.i === selected) ?? null;
  const notes = collectSegmentNotes(model.cells, noteBySegment);
  const notedSegments = model.cells.filter((cell) => (noteBySegment[cell.i] ?? "").trim() !== "").map((cell) => cell.i);
  const sheetStyle = model.sprite ? ({ "--storyboard": `url(${model.sprite.url})` } as CSSProperties) : undefined;

  const playFrom = (startSec: number) => {
    const element = document.querySelector<HTMLVideoElement>(PLAYER_SELECTOR);
    element?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    playFromSegmentStart(element, startSec);
  };

  return (
    <div style={sheetStyle} className="space-y-6">
      <StepStrip steps={steps} line={runningLine} fraction={runningFraction} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        <div className="min-w-0 space-y-4">
          <PlayerArea player={player} emptyText={emptyPlayerText} />
          <TimelineStrip cells={model.cells} sprite={model.sprite} isFramesMissing={model.isFramesMissing} selected={selected} onSelect={setPickedSegment} notedSegments={notedSegments} />
          <SegmentPanel cell={selectedCell} sprite={model.sprite} isFramesMissing={model.isFramesMissing} canReturn={box.canReturn} canPlay={player !== null} note={noteBySegment[selected ?? -1] ?? ""} onPlay={playFrom}
            onNoteChange={(note) => selected !== null && setNoteBySegment((current) => ({ ...current, [selected]: note }))} />
        </div>
        <div className="min-w-0 space-y-6">
          <OwnerBoxView box={box} videoId={videoId} assetId={assetId} notes={notes} />
          {children}
        </div>
      </div>
    </div>
  );
}
