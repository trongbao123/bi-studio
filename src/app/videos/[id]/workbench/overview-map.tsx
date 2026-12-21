import type { MouseEvent } from "react";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { indexByIndex } from "./lane-layout";
import { overviewBlocks, overviewViewport } from "./timeline-model";
import type { WorkbenchSegment } from "./workbench-tracks";

/** Phần trăm đầy đủ. */
const FULL_PERCENT = 100;

/** Dữ liệu thanh Toàn video. */
export interface OverviewMapProps {
  /** Các đoạn. */
  segments: readonly WorkbenchSegment[];
  /** Tổng thời lượng, giây. */
  duration: number;
  /** Đoạn đang chọn. */
  selectedSegment: number | undefined;
  /** Vị trí cuộn của làn, pixel. */
  scrollLeft: number;
  /** Bề rộng cửa sổ nhìn của làn, pixel. */
  width: number;
  /** Pixel mỗi giây của làn. */
  scale: number;
  /** Cuộn làn tới một thời điểm khi bấm vào thanh. */
  onScrollToTime: (seconds: number) => void;
}

/**
 * Thanh Toàn video: poster đoạn thu nhỏ cùng khung cửa sổ đang nhìn; bấm để cuộn timeline tới đó.
 *
 * @param props - Các đoạn, thời lượng và cửa sổ nhìn.
 * @returns Thanh 26px.
 */
export function OverviewMap({ segments, duration, selectedSegment, scrollLeft, width, scale, onScrollToTime }: OverviewMapProps) {
  const blocks = overviewBlocks(segments, duration);
  const viewport = overviewViewport({ scrollLeft, width, scale, duration });
  const segmentByIndex = indexByIndex(segments);

  const scrollToClick = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
    onScrollToTime(Math.min(Math.max(ratio, 0), 1) * duration);
  };

  return (
    <div className="wb-nav">
      <span className="wb-lab">Toàn video</span>
      <div className="wb-map" role="presentation" onClick={scrollToClick}>
        {blocks.map(({ index, leftPct, widthPct }) => {
          const segment = segmentByIndex.get(index);
          const isWaiting = segment?.state === SegmentState.Wait;
          const posterStyle = segment?.posterUrl ? { backgroundImage: `url(${segment.posterUrl})` } : segment?.frame;

          return <span key={index} className={`wb-n${isWaiting ? " wb-wait" : ""}${index === selectedSegment ? " wb-n-sel" : ""}`} style={{ left: `${leftPct}%`, width: `${widthPct}%`, ...posterStyle }} />;
        })}
        <span className="wb-vp" style={{ left: `${viewport.leftPct}%`, width: `${Math.min(viewport.widthPct, FULL_PERCENT)}%` }} />
      </div>
    </div>
  );
}
