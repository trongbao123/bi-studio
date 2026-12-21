import { describe, expect, it } from "vitest";
import { ZOOM_LEVELS } from "./constants/workbench.constant";
import { automaticScaleFor, blockDurationText, isNarrowBlock, laneBlocks, rulerTicks, segmentAt, zoomKeepingNeedle, zoomLevelsWith } from "./lane-layout";

/** Tạo `count` khối liên tiếp, mỗi khối `length` giây. */
function consecutiveItems(count: number, length: number) {
  return Array.from({ length: count }, (_, index) => ({ index, start: index * length, end: (index + 1) * length }));
}

describe("laneBlocks", () => {
  it("AC-10 khối liền dải: left = start × scale, width = độ dài × scale, không hở", () => {
    const items = consecutiveItems(3, 10);
    const blocks = laneBlocks({ items, scale: 6, viewStart: 0, viewEnd: 30, selected: undefined });

    expect(blocks.map(({ left, width }) => [left, width])).toEqual([[0, 60], [60, 60], [120, 60]]);
  });

  it("edge 1 khối ngắn hơn 0,5 s vẫn rộng tối thiểu 24px", () => {
    const items = [{ index: 0, start: 1, end: 1.2 }];
    const [block] = laneBlocks({ items, scale: 6, viewStart: 0, viewEnd: 10, selected: undefined });

    expect(block.width).toBe(24);
    expect(block.left).toBe(6);
  });

  it("AC-15 đánh dấu đúng khối đang chọn và dùng index làm key", () => {
    const items = consecutiveItems(3, 10);
    const blocks = laneBlocks({ items, scale: 6, viewStart: 0, viewEnd: 30, selected: 1 });

    expect(blocks.map(({ key, selected }) => [key, selected])).toEqual([["0", false], ["1", true], ["2", false]]);
  });

  it("AC-43 cửa sổ trên 1.000 câu chỉ trả các khối giao cửa sổ", () => {
    const items = consecutiveItems(1200, 5);
    const blocks = laneBlocks({ items, scale: 6, viewStart: 100, viewEnd: 160, selected: undefined });

    expect(blocks.length).toBeLessThanOrEqual(13);
    expect(blocks.length).toBeGreaterThanOrEqual(12);
    expect(blocks[0].key).toBe("20");
  });

  it("mảng rỗng hoặc cửa sổ ngoài dữ liệu -> không khối", () => {
    expect(laneBlocks({ items: [], scale: 6, viewStart: 0, viewEnd: 30, selected: undefined })).toEqual([]);
    const items = consecutiveItems(2, 10);
    expect(laneBlocks({ items, scale: 6, viewStart: 100, viewEnd: 130, selected: undefined })).toEqual([]);
  });
});

describe("rulerTicks", () => {
  it("giãn mốc theo scale và chỉ trong cửa sổ", () => {
    const ticks = rulerTicks({ viewStart: 0, viewEnd: 60, scale: 6, duration: 5400 });

    expect(ticks.map(({ at }) => at)).toEqual([0, 20, 40, 60]);
    expect(ticks.map(({ left }) => left)).toEqual([0, 120, 240, 360]);
  });

  it("edge 2 mốc không vượt thời lượng và duration 0 không sinh NaN", () => {
    const clipped = rulerTicks({ viewStart: 0, viewEnd: 60, scale: 6, duration: 30 });
    expect(clipped.map(({ at }) => at)).toEqual([0, 20]);

    const empty = rulerTicks({ viewStart: 0, viewEnd: 60, scale: 6, duration: 0 });
    expect(empty.every(({ at, left }) => Number.isFinite(at) && Number.isFinite(left))).toBe(true);
  });

  it("scale không dương -> không mốc", () => {
    expect(rulerTicks({ viewStart: 0, viewEnd: 60, scale: 0, duration: 100 })).toEqual([]);
  });
});

describe("zoomKeepingNeedle", () => {
  it("AC-13 zoom 6 -> 24 giữ kim trong cửa sổ", () => {
    const needle = 100;
    const width = 1000;
    const scrollLeft = zoomKeepingNeedle({ needle, oldScale: 6, newScale: 24, scrollLeft: 500, width });
    const needleX = needle * 24;

    expect(needleX).toBeGreaterThanOrEqual(scrollLeft);
    expect(needleX).toBeLessThanOrEqual(scrollLeft + width);
  });

  it("kim đang ngoài cửa sổ vẫn được kéo vào mép cửa sổ, scrollLeft không âm", () => {
    const scrollLeft = zoomKeepingNeedle({ needle: 10, oldScale: 6, newScale: 24, scrollLeft: 500, width: 1000 });
    expect(scrollLeft).toBeGreaterThanOrEqual(0);
    expect(10 * 24).toBeGreaterThanOrEqual(scrollLeft);

    expect(zoomKeepingNeedle({ needle: 0, oldScale: 6, newScale: 3, scrollLeft: 0, width: 800 })).toBe(0);
  });
});

describe("zoomLevelsWith", () => {
  it("mức tự tính nằm sẵn trong bộ mức thì giữ nguyên, khác thì chèn đúng thứ tự", () => {
    expect(zoomLevelsWith(6)).toEqual([...ZOOM_LEVELS]);
    expect(zoomLevelsWith(8)).toEqual([3, 6, 8, 12, 24]);
  });
});

describe("segmentAt", () => {
  const segments = consecutiveItems(3, 10);

  it("AC-14 tra đoạn chứa thời điểm, biên trái bao gồm, biên phải loại trừ", () => {
    expect(segmentAt(segments, 0)).toBe(0);
    expect(segmentAt(segments, 9.99)).toBe(0);
    expect(segmentAt(segments, 10)).toBe(1);
    expect(segmentAt(segments, 25)).toBe(2);
  });

  it("ngoài biên rơi về đoạn đầu hoặc đoạn cuối, không có đoạn -> undefined", () => {
    expect(segmentAt(segments, -5)).toBe(0);
    expect(segmentAt(segments, 30)).toBe(2);
    expect(segmentAt(segments, 999)).toBe(2);
    expect(segmentAt([], 3)).toBeUndefined();
  });
});

describe("blockDurationText", () => {
  it("AC-10 dưới 60 s hiện một chữ số lẻ, từ 60 s hiện đồng hồ", () => {
    expect(blockDurationText(11.7)).toBe("11.7s");
    expect(blockDurationText(0)).toBe("0.0s");
    expect(blockDurationText(60)).toBe("1:00");
    expect(blockDurationText(75)).toBe("1:15");
    expect(blockDurationText(59.96)).toBe("1:00");
  });

  it("giá trị không hợp lệ không sinh NaN", () => {
    expect(blockDurationText(Number.NaN)).toBe("0.0s");
    expect(blockDurationText(-3)).toBe("0.0s");
  });
});

describe("automaticScaleFor", () => {
  it("AC-10 câu trung bình 3 giây -> mức đủ để câu rộng tối thiểu 64px", () => {
    const cues = consecutiveItems(100, 3);
    const scale = automaticScaleFor({ cues, duration: 300 });

    expect(scale * 3).toBeGreaterThanOrEqual(64);
    expect(scale).toBe(22);
  });

  it("câu rất ngắn bị kẹp ở mức lớn nhất, câu rất dài bị kẹp ở mức nhỏ nhất hợp lý", () => {
    expect(automaticScaleFor({ cues: consecutiveItems(100, 0.5), duration: 50 })).toBe(24);
    expect(automaticScaleFor({ cues: consecutiveItems(10, 60), duration: 600 })).toBe(6);
  });

  it("không có câu hoặc thời lượng không hợp lệ -> mức mặc định 12", () => {
    expect(automaticScaleFor({ cues: [], duration: 300 })).toBe(12);
    expect(automaticScaleFor({ cues: consecutiveItems(5, 3), duration: 0 })).toBe(12);
  });
});

describe("isNarrowBlock", () => {
  it("khối hẹp hơn 48px chỉ hiện số", () => {
    expect(isNarrowBlock(47)).toBe(true);
    expect(isNarrowBlock(48)).toBe(false);
    expect(isNarrowBlock(300)).toBe(false);
  });
});
