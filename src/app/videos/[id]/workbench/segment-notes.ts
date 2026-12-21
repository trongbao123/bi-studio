import type { SegmentNote } from "../timeline/timeline-data";
import type { WorkbenchSegment } from "./workbench-tracks";

/**
 * Gom ghi chú các đoạn thành danh sách gửi cho `returnVideoWithNotes`.
 *
 * @param segments - Các đoạn, theo thứ tự thời gian.
 * @param noteBySegment - Ghi chú gõ ở từng đoạn, tra theo số thứ tự đoạn.
 * @returns Ghi chú không trắng của đoạn có mốc giờ, theo thứ tự đoạn, kèm mốc giờ của đoạn.
 */
export function workbenchSegmentNotes(segments: readonly WorkbenchSegment[], noteBySegment: Readonly<Record<number, string>>): SegmentNote[] {
  const notes: SegmentNote[] = [];
  for (const segment of segments) {
    const note = (noteBySegment[segment.index] ?? "").trim();
    if (note && segment.hasTimecode) notes.push({ at: segment.start, until: segment.end, note });
  }

  return notes;
}
