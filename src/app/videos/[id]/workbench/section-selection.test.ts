import { describe, expect, it } from "vitest";
import { keepSectionSelection, latestViewableSection } from "./section-selection";

const cells = (viewable: number) => Array.from({ length: 4 }, (_, index) => ({ index, url: index < viewable ? `/clip-${index}` : null }));

describe("chọn đoạn xem trước", () => {
  it("AC-9 [YC-1] làm mới có đoạn mới vẫn giữ đoạn đang chọn", () => {
    expect(keepSectionSelection({ cells: cells(3), current: 0 })).toBe(0);
  });

  it("AC-9 [YC-1] chưa chọn gì thì nhận đoạn xong mới nhất", () => {
    expect(keepSectionSelection({ cells: cells(2), current: null })).toBe(1);
    expect(keepSectionSelection({ cells: cells(0), current: null })).toBeNull();
  });

  it("AC-9 [YC-1] đoạn đang chọn mất clip thì về đoạn mới nhất", () => {
    expect(keepSectionSelection({ cells: cells(2), current: 3 })).toBe(1);
    expect(latestViewableSection(cells(3))).toBe(2);
  });
});
