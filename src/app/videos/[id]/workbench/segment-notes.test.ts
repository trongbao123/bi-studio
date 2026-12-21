import { describe, expect, it } from "vitest";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { workbenchSegmentNotes } from "./segment-notes";
import type { WorkbenchSegment } from "./workbench-tracks";

/** Đoạn mẫu. */
function segment(index: number, overrides: Partial<WorkbenchSegment> = {}): WorkbenchSegment {
  return { index, start: index * 10, end: index * 10 + 10, label: "", posterUrl: null, frame: undefined, state: SegmentState.Done, needsTts: false, hasTimecode: true, ...overrides };
}

describe("workbenchSegmentNotes", () => {
  it("AC-32 gom ghi chú không trắng theo thứ tự đoạn kèm mốc giờ", () => {
    const notes = workbenchSegmentNotes([segment(0), segment(1), segment(2)], { 2: "  ảnh lệch ", 0: "câu sai", 1: "   " });

    expect(notes).toEqual([{ at: 0, until: 10, note: "câu sai" }, { at: 20, until: 30, note: "ảnh lệch" }]);
  });

  it("AC-32 đoạn chưa có mốc giờ không nhận ghi chú", () => {
    const notes = workbenchSegmentNotes([segment(0, { start: 0, end: 0, hasTimecode: false })], { 0: "x" });

    expect(notes).toEqual([]);
  });

  it("không có ghi chú -> rỗng", () => {
    expect(workbenchSegmentNotes([segment(0)], {})).toEqual([]);
  });
});
