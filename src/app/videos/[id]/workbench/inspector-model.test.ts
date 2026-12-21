import { describe, expect, it } from "vitest";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { InspectorTab } from "./enums/InspectorTab.enum";
import { defaultInspectorTab, noteAvailability, segmentHeader } from "./inspector-model";
import type { WorkbenchCue, WorkbenchSegment } from "./workbench-tracks";

const SEGMENT: WorkbenchSegment = {
  index: 8, start: 1927, end: 2172, label: "Tiệm sửa xe", posterUrl: null, frame: undefined, state: SegmentState.Done, needsTts: false, hasTimecode: true,
};

/** Câu mẫu thuộc đoạn 8. */
function cue(index: number, needsTts: boolean, segmentIndex = 8): WorkbenchCue {
  return { index, segmentIndex, start: 1927, end: 1930, text: "x", needsTts };
}

describe("defaultInspectorTab", () => {
  it("AC-17 có đoạn thì mở tab Đoạn đang chọn, không có đoạn thì mở Cả video", () => {
    expect(defaultInspectorTab({ segmentCount: 22 })).toBe(InspectorTab.Segment);
    expect(defaultInspectorTab({ segmentCount: 0 })).toBe(InspectorTab.Video);
  });
});

describe("segmentHeader", () => {
  it("AC-16 tiêu đề, khoảng giờ và thời lượng của đoạn", () => {
    const header = segmentHeader({ segment: SEGMENT, cues: [] });

    expect(header.title).toBe("Đoạn 9 · Tiệm sửa xe");
    expect(header.range).toBe("32:07 – 36:12 · 4:05");
    expect(header.retellText).toBeNull();
  });

  it("AC-11 đếm câu cần đọc lại của đúng đoạn này", () => {
    const cues = [cue(1, true), cue(2, true), cue(3, false), cue(4, true, 9)];

    expect(segmentHeader({ segment: SEGMENT, cues }).retellText).toBe("2 câu cần đọc lại");
  });

  it("đoạn cần đọc lại mà không có câu theo thời gian -> báo theo đoạn", () => {
    expect(segmentHeader({ segment: { ...SEGMENT, needsTts: true }, cues: [] }).retellText).toBe("Cần đọc lại");
  });

  it("edge 2 đoạn chưa có mốc giờ -> nói rõ", () => {
    const header = segmentHeader({ segment: { ...SEGMENT, start: 0, end: 0, hasTimecode: false }, cues: [] });

    expect(header.range).toBe("Chưa có mốc giờ");
  });
});

describe("noteAvailability", () => {
  it("AC-31 ghi chú dùng được khi video Trả về được và đoạn có mốc giờ", () => {
    expect(noteAvailability({ canReturn: true, hasTimecode: true })).toEqual({ isEnabled: true, reason: null });
  });

  it("AC-31 khoá kèm lý do cụ thể", () => {
    expect(noteAvailability({ canReturn: false, hasTimecode: true })).toEqual({ isEnabled: false, reason: "Ghi chú đoạn dùng được khi video chờ bạn duyệt." });
    expect(noteAvailability({ canReturn: true, hasTimecode: false }).reason).toBe("Đoạn này chưa có mốc giờ nên chưa ghi chú được.");
  });
});
