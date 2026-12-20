"use client";

import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import type { TimelineCell } from "@/lib/storyboard/storyboard.types";
import { buildFrameStyle, formatClock, hasTimecode, type TimelineSprite } from "./timeline-data";

/** Chữ trạng thái của đoạn. */
const STATE_LABEL: Record<SegmentState, string> = {
  [SegmentState.Done]: "Đã xong",
  [SegmentState.Run]: "Đang làm",
  [SegmentState.Wait]: "Chưa tới",
};

/** Chữ của ô sọc khi video đã dựng xong nhưng chưa có ảnh lưới. */
const FRAMES_MISSING_LABEL = "Chưa có khung hình";

/** Số dòng của ô ghi chú theo đoạn. */
const NOTE_ROWS = 3;

/** Câu giải thích khi chưa ghi chú được vì video chưa ở bước chờ duyệt. */
const NOTE_UNAVAILABLE_TEXT = "Ghi chú đoạn dùng được khi video chờ bạn duyệt.";

/** Câu hiện khi đoạn chưa có chữ. */
const NO_TEXT = "Chưa có chữ của đoạn này.";

/** Câu giải thích khi chưa phát được đoạn. */
const CANNOT_PLAY_REASON = "Phát được khi video đã dựng xong và đoạn có mốc giờ.";

/**
 * Đưa trình phát tới mốc bắt đầu đoạn rồi phát.
 *
 * @param player - Thẻ video của trình phát, null khi chưa có.
 * @param startSec - Giây bắt đầu đoạn.
 * @remarks Trình duyệt có thể từ chối phát (nguồn đổi giữa chừng, bị chặn tự phát); khi đó trình phát đứng ở mốc đã nhảy tới và lỗi chỉ được ghi cảnh báo, không chặn trang.
 */
export async function playFromSegmentStart(player: HTMLVideoElement | null, startSec: number): Promise<void> {
  if (!player) return;

  player.currentTime = startSec;
  try {
    await player.play();
  } catch (error) {
    console.warn("Không phát được đoạn", error);
  }
}

/** Props của khối đoạn đang chọn. */
interface SegmentPanelProps {
  /** Đoạn đang chọn, null khi chưa có đoạn nào. */
  cell: TimelineCell | null;
  /** Ảnh lưới, null khi chưa có khung hình thật. */
  sprite: TimelineSprite | null;
  /** Video đã dựng xong nhưng chưa có khung hình: ô sọc ghi Chưa có khung hình. */
  isFramesMissing: boolean;
  /** Video đang ở trạng thái Trả về được; không thì không nhận ghi chú. */
  canReturn: boolean;
  /** Trình phát có sẵn để nhảy tới mốc. */
  canPlay: boolean;
  /** Ghi chú đang gõ cho đoạn này. */
  note: string;
  /** Gọi khi gõ ghi chú. */
  onNoteChange: (note: string) => void;
  /** Gọi khi bấm Phát đoạn này. */
  onPlay: (startSec: number) => void;
}

/**
 * Dòng mô tả đoạn: số thứ tự, mốc giờ, trạng thái.
 *
 * @param cell - Đoạn đang chọn.
 * @param isFramesMissing - Video đã dựng xong nhưng chưa có khung hình.
 * @returns Chữ ngăn bằng dấu chấm giữa.
 */
function describeSegment(cell: TimelineCell, isFramesMissing: boolean): string {
  const range = hasTimecode(cell) ? `${formatClock(cell.start)}–${formatClock(cell.end)}` : "chưa có mốc giờ";

  const isWaitingForFrame = isFramesMissing && cell.state === SegmentState.Wait;
  const stateLabel = isWaitingForFrame ? FRAMES_MISSING_LABEL : STATE_LABEL[cell.state];
  const description = `Đoạn ${cell.i + 1} · ${range} · ${stateLabel}`;

  return description;
}

/**
 * Khối đoạn đang chọn: khung to, mốc giờ, chữ truyện, nút phát và ô ghi chú gửi kèm khi Trả về.
 *
 * @param props - đoạn, ảnh lưới, ghi chú và hai hàm gọi lại
 * @returns khối đoạn, null khi chưa có đoạn
 */
export function SegmentPanel({ cell, sprite, isFramesMissing, canReturn, canPlay, note, onNoteChange, onPlay }: SegmentPanelProps) {
  if (!cell) return null;

  const frameStyle = buildFrameStyle(cell, sprite);
  const isPlayable = canPlay && hasTimecode(cell);

  return (
    <section aria-label="Đoạn đang chọn" className="grid gap-4 rounded-2xl border border-border-strong bg-panel p-5 md:grid-cols-[minmax(0,280px)_1fr]">
      <div style={frameStyle} className={`aspect-video w-full rounded-lg bg-cover ${frameStyle ? "" : "bg-panel-2"}`} role="img" aria-label={frameStyle ? `Khung hình đoạn ${cell.i + 1}` : "Chưa có khung hình"} />
      <div className="min-w-0 space-y-4">
        <p className="text-sm text-muted">{describeSegment(cell, isFramesMissing)}</p>
        <p className={`text-base leading-relaxed ${cell.text ? "" : "text-muted"}`}>{cell.text || NO_TEXT}</p>
        <div className="space-y-1">
          <button type="button" disabled={!isPlayable} onClick={() => onPlay(cell.start)} className="inline-flex min-h-11 items-center rounded-xl border border-border-strong px-4 text-base font-semibold hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60">
            ▶ Phát đoạn này
          </button>
          {!isPlayable && <p className="text-sm text-muted">{CANNOT_PLAY_REASON}</p>}
        </div>
        {!canReturn && <p className="text-sm text-muted">{NOTE_UNAVAILABLE_TEXT}</p>}
        {canReturn && hasTimecode(cell) && (
          <label className="block space-y-1">
            <span className="text-sm text-muted">Ghi chú cho đoạn này (gửi kèm mốc giờ khi bấm Trả về)</span>
            <textarea value={note} onChange={(event) => onNoteChange(event.target.value)} rows={NOTE_ROWS} placeholder="Ví dụ: ảnh lệch, câu đọc sai…" className="w-full rounded-lg border border-border-strong bg-panel-2 p-3 text-base" />
          </label>
        )}
      </div>
    </section>
  );
}
