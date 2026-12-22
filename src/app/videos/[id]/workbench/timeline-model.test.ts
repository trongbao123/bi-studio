import { describe, expect, it } from "vitest";
import { TimelineKeyAction } from "./enums/TimelineKeyAction.enum";
import {
  adjacentSegmentIndex, canMeasureWaveform, followScrollLeft, overviewBlocks, overviewSeekTime, overviewViewport, scaleText, steppedScale,
  timeAtPointer, timelineKeyAction, timelineSummary,
} from "./timeline-model";

const SEGMENTS = [{ index: 0, start: 0, end: 10 }, { index: 1, start: 10, end: 30 }, { index: 2, start: 30, end: 40 }];

describe("adjacentSegmentIndex", () => {
  it("AC-13 đoạn trước/sau, không vượt biên", () => {
    expect(adjacentSegmentIndex({ segments: SEGMENTS, currentIndex: 1, direction: 1 })).toBe(2);
    expect(adjacentSegmentIndex({ segments: SEGMENTS, currentIndex: 1, direction: -1 })).toBe(0);
    expect(adjacentSegmentIndex({ segments: SEGMENTS, currentIndex: 2, direction: 1 })).toBe(2);
    expect(adjacentSegmentIndex({ segments: SEGMENTS, currentIndex: 0, direction: -1 })).toBe(0);
  });

  it("chưa chọn đoạn thì vào đoạn đầu; không có đoạn thì undefined", () => {
    expect(adjacentSegmentIndex({ segments: SEGMENTS, currentIndex: undefined, direction: 1 })).toBe(0);
    expect(adjacentSegmentIndex({ segments: [], currentIndex: undefined, direction: 1 })).toBeUndefined();
  });
});

describe("overview (Toàn video)", () => {
  it("AC-9 khối theo phần trăm thời lượng, liền dải", () => {
    const blocks = overviewBlocks(SEGMENTS, 40);

    expect(blocks.map(({ leftPct, widthPct }) => [leftPct, widthPct])).toEqual([[0, 25], [25, 50], [75, 25]]);
  });

  it("edge 2 thời lượng 0 -> không khối, không NaN", () => {
    expect(overviewBlocks(SEGMENTS, 0)).toEqual([]);
    expect(overviewViewport({ scrollLeft: 0, width: 800, scale: 6, duration: 0 })).toEqual({ leftPct: 0, widthPct: 100 });
  });

  it("khung cửa sổ theo vị trí cuộn và bị kẹp trong 0–100%", () => {
    expect(overviewViewport({ scrollLeft: 600, width: 1200, scale: 6, duration: 400 })).toEqual({ leftPct: 25, widthPct: 50 });
    expect(overviewViewport({ scrollLeft: 0, width: 5000, scale: 6, duration: 100 })).toEqual({ leftPct: 0, widthPct: 100 });
  });

  it("bấm tỉ lệ -> thời điểm, kẹp trong video", () => {
    expect(overviewSeekTime({ ratio: 0.5, duration: 200 })).toBe(100);
    expect(overviewSeekTime({ ratio: -1, duration: 200 })).toBe(0);
    expect(overviewSeekTime({ ratio: 2, duration: 200 })).toBe(200);
  });
});

describe("timelineKeyAction", () => {
  it("edge 15 ←/→ đoạn trước/sau, Space phát/dừng, phím khác bỏ qua", () => {
    expect(timelineKeyAction("ArrowLeft")).toBe(TimelineKeyAction.PreviousSegment);
    expect(timelineKeyAction("ArrowRight")).toBe(TimelineKeyAction.NextSegment);
    expect(timelineKeyAction(" ")).toBe(TimelineKeyAction.TogglePlay);
    expect(timelineKeyAction("a")).toBeNull();
  });
});

describe("followScrollLeft", () => {
  it("AC-14 kim ra ngoài cửa sổ thì cuộn để kim ở 1/4 cửa sổ", () => {
    expect(followScrollLeft({ needleX: 2000, scrollLeft: 0, width: 800 })).toBe(1800);
    expect(followScrollLeft({ needleX: 100, scrollLeft: 500, width: 800 })).toBe(0);
  });

  it("kim còn trong cửa sổ thì không cuộn", () => {
    expect(followScrollLeft({ needleX: 300, scrollLeft: 0, width: 800 })).toBeNull();
  });
});

describe("pointer, zoom và chữ", () => {
  it("timeAtPointer: toạ độ con trỏ -> giây, không âm", () => {
    expect(timeAtPointer({ pointerX: 400, laneLeft: 100, scale: 6 })).toBe(50);
    expect(timeAtPointer({ pointerX: 50, laneLeft: 100, scale: 6 })).toBe(0);
    expect(timeAtPointer({ pointerX: 400, laneLeft: 100, scale: 0 })).toBe(0);
  });

  it("steppedScale đi lên/xuống từng mức và dừng ở biên", () => {
    const levels = [3, 6, 12, 24];

    expect(steppedScale({ levels, scale: 6, direction: 1 })).toBe(12);
    expect(steppedScale({ levels, scale: 6, direction: -1 })).toBe(3);
    expect(steppedScale({ levels, scale: 24, direction: 1 })).toBe(24);
    expect(steppedScale({ levels, scale: 3, direction: -1 })).toBe(3);
    expect(steppedScale({ levels, scale: 8, direction: 1 })).toBe(12);
  });

  it("canMeasureWaveform chỉ khi 0 < thời lượng ≤ 900 s", () => {
    expect(canMeasureWaveform(900)).toBe(true);
    expect(canMeasureWaveform(901)).toBe(false);
    expect(canMeasureWaveform(0)).toBe(false);
  });

  it("scaleText và timelineSummary", () => {
    expect(scaleText(12)).toBe("12 px/giây");
    expect(timelineSummary({ segmentCount: 22, duration: 5404 })).toBe("22 đoạn · 1:30:04");
    expect(timelineSummary({ segmentCount: 0, duration: 0 })).toBe("0 đoạn");
  });
});
