import { describe, expect, it } from "vitest";
import { keepSectionSelection, latestViewableSection } from "./section-selection";

const cells = (viewable: number) => Array.from({ length: 4 }, (_, index) => ({ index, url: index < viewable ? `/clip-${index}` : null }));
const untouched = { hasInteracted: false, isPlaying: false };
const touched = { hasInteracted: true, isPlaying: false };

describe("chọn đoạn xem trước", () => {
  it("AC-9 [YC-1] lần đầu lưu đoạn cụ thể; chưa đụng gì thì theo đoạn mới", () => {
    const first = keepSectionSelection({ cells: cells(2), current: null, ...untouched });

    expect(first).toEqual({ index: 1, url: "/clip-1" });
    expect(keepSectionSelection({ cells: cells(3), current: first, ...untouched })).toEqual({ index: 2, url: "/clip-2" });
    expect(keepSectionSelection({ cells: cells(0), current: null, ...untouched })).toBeNull();
  });

  it("AC-9 [YC-1] đã bấm ô hoặc đã phát thì giữ qua nhiều lần làm mới", () => {
    const current = { index: 0, url: "/clip-0" };
    const second = keepSectionSelection({ cells: cells(2), current, ...touched });

    expect(keepSectionSelection({ cells: cells(4), current: second, ...touched })).toEqual(current);
  });

  it("AC-9 [YC-1] đang phát thì không đổi src kể cả khi đoạn mất clip", () => {
    const current = { index: 3, url: "/clip-3" };

    expect(keepSectionSelection({ cells: cells(0), current, hasInteracted: true, isPlaying: true })).toEqual(current);
    expect(keepSectionSelection({ cells: cells(2), current, ...touched })).toEqual({ index: 1, url: "/clip-1" });
    expect(latestViewableSection(cells(3))).toBe(2);
  });
});
