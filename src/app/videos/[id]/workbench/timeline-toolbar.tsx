import type { ReactNode } from "react";
import { Minus, Plus, SkipBack, SkipForward } from "lucide-react";
import { mediaClock } from "@/lib/radio-editor/timeline";
import { scaleText, timelineSummary } from "./timeline-model";

/** Cỡ biểu tượng trên thanh công cụ timeline, pixel. */
const ICON_SIZE = 16;

/** Dữ liệu thanh công cụ timeline. */
export interface TimelineToolbarProps {
  /** Giây hiện tại của kim. */
  time: number;
  /** Mức thu phóng hiện tại. */
  scale: number;
  /** Số đoạn. */
  segmentCount: number;
  /** Tổng thời lượng, giây. */
  duration: number;
  /** Số câu cần đọc lại. */
  retellCount: number;
  /** Đổi sang đoạn trước (-1) hoặc sau (1). */
  onStep: (direction: -1 | 1) => void;
  /** Phóng to (1) hoặc thu nhỏ (-1) một mức. */
  onZoom: (direction: -1 | 1) => void;
  /** Tới câu cần đọc lại đầu tiên. */
  onJumpToRetell: () => void;
  /** Điều khiển phụ đặt trước phần tóm tắt, ví dụ đo dạng sóng. */
  children?: ReactNode;
}

/**
 * Thanh công cụ trên cùng của timeline: đoạn trước/sau, đồng hồ, thu phóng, chip câu cần đọc lại và tóm tắt.
 *
 * @param props - Dữ liệu thanh công cụ.
 * @returns Thanh công cụ 36px.
 */
export function TimelineToolbar({ time, scale, segmentCount, duration, retellCount, onStep, onZoom, onJumpToRetell, children }: TimelineToolbarProps) {
  return (
    <div className="wb-tl-bar">
      <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn trước" onClick={() => onStep(-1)}><SkipBack size={ICON_SIZE} aria-hidden="true" /></button>
      <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Đoạn sau" onClick={() => onStep(1)}><SkipForward size={ICON_SIZE} aria-hidden="true" /></button>
      <span className="wb-clock">{mediaClock(time)}</span>
      <div className="wb-zoom">
        <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Thu nhỏ" onClick={() => onZoom(-1)}><Minus size={ICON_SIZE} aria-hidden="true" /></button>
        <output>{scaleText(scale)}</output>
        <button type="button" className="wb-btn wb-icon-btn wb-ghost" aria-label="Phóng to" onClick={() => onZoom(1)}><Plus size={ICON_SIZE} aria-hidden="true" /></button>
      </div>
      <span className="wb-spacer" />
      {children}
      {retellCount > 0 && <button type="button" className="wb-chip wb-warn" onClick={onJumpToRetell}><i />{retellCount} câu cần đọc lại</button>}
      <span className="wb-t3">{timelineSummary({ segmentCount, duration })}</span>
    </div>
  );
}
