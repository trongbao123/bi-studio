import { describe, expect, it } from "vitest";
import { closeAllActs, initialOpenActs, nextWarningCursor, openAllActs, toggleAct } from "./notebook-state";

const GROUPS = [
  { act: 1, label: "A", blockIndexes: [0, 1] },
  { act: 2, label: "B", blockIndexes: [2] },
  { act: 4, label: "D", blockIndexes: [3, 4] },
];

describe("trạng thái gập/mở hồi và nhảy cảnh báo (AC-10)", () => {
  it("AC-10: chỉ hồi có khối cảnh báo mở sẵn", () => {
    expect(initialOpenActs({ groups: GROUPS, warningBlocks: [4], hasGlobalIssues: false })).toEqual([4]);
  });

  it("AC-10: cảnh báo chung chưa có vị trí thì mở thêm hồi đầu", () => {
    expect(initialOpenActs({ groups: GROUPS, warningBlocks: [4], hasGlobalIssues: true })).toEqual([1, 4]);
  });

  it("AC-10: không có cảnh báo nào thì vẫn mở hồi đầu để có chữ để đọc", () => {
    expect(initialOpenActs({ groups: GROUPS, warningBlocks: [], hasGlobalIssues: false })).toEqual([1]);
    expect(initialOpenActs({ groups: [], warningBlocks: [], hasGlobalIssues: false })).toEqual([]);
  });

  it("AC-10: bấm đầu hồi đảo trạng thái; Mở tất cả và Gập tất cả", () => {
    expect(toggleAct([1], 2)).toEqual([1, 2]);
    expect(toggleAct([1, 2], 1)).toEqual([2]);
    expect(openAllActs(GROUPS)).toEqual([1, 2, 4]);
    expect(closeAllActs()).toEqual([]);
  });

  it("AC-10: 'Tới cảnh báo i/n' đi vòng tròn từ cảnh báo 1", () => {
    expect(nextWarningCursor(-1, 2)).toBe(0);
    expect(nextWarningCursor(0, 2)).toBe(1);
    expect(nextWarningCursor(1, 2)).toBe(0);
    expect(nextWarningCursor(0, 0)).toBe(-1);
  });
});
