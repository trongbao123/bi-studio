import { describe, expect, it } from "vitest";
import { MAX_SEGMENT_SECONDS } from "./constants/storyboard.constant";
import { buildSegments, timelineCells } from "./segments";
import type { StoryboardIndex, StoryboardSegment } from "./storyboard.types";

const SEGMENT_COUNT = 12;
const GRID_COLS = 10;

function makeSegments(count: number): StoryboardSegment[] {
  return Array.from({ length: count }, (_, i) => ({ i, start: i * 10, end: i * 10 + 10, text: `đoạn ${i}` }));
}

function makeIndex(sourceAssetId: number): StoryboardIndex {
  return { v: 1, sourceAssetId, spriteAssetId: 99, cols: GRID_COLS, cellW: 320, cellH: 180, segments: makeSegments(SEGMENT_COUNT) };
}

describe("buildSegments", () => {
  it("mỗi bound một đoạn, chữ nối từ cue giao với bound", () => {
    const cues = [
      { start: 0, end: 4, text: "một" },
      { start: 4, end: 9, text: "hai" },
      { start: 10, end: 15, text: "ba" },
      { start: 20, end: 25, text: "bốn" },
      { start: 26, end: 30, text: "năm" },
    ];
    const bounds = [{ start: 0, end: 10 }, { start: 10, end: 20 }, { start: 20, end: 30 }];
    const segments = buildSegments({ cues, bounds });
    expect(segments).toEqual([
      { i: 0, start: 0, end: 10, text: "một hai" },
      { i: 1, start: 10, end: 20, text: "ba" },
      { i: 2, start: 20, end: 30, text: "bốn năm" },
    ]);
  });

  it("không bound: gộp cue liên tục thành các đoạn không dài quá MAX_SEGMENT_SECONDS", () => {
    const cues = Array.from({ length: 10 }, (_, i) => ({ start: i * 5, end: i * 5 + 5, text: `c${i}` }));
    const segments = buildSegments({ cues });
    expect(segments.length).toBeGreaterThan(1);
    for (const segment of segments) expect(segment.end - segment.start).toBeLessThanOrEqual(MAX_SEGMENT_SECONDS);
    expect(segments.map((segment) => segment.i)).toEqual(segments.map((_, i) => i));
    expect(segments.map((segment) => segment.text).join(" ")).toBe(cues.map((cue) => cue.text).join(" "));
  });
});

describe("timelineCells", () => {
  it("index khớp assetId: mọi ô done kèm frame theo lưới", () => {
    const cells = timelineCells({ index: makeIndex(7), longAssetId: 7, ttsPart: null, fallback: [] });
    expect(cells).toHaveLength(SEGMENT_COUNT);
    expect(cells.every((cell) => cell.state === "done")).toBe(true);
    expect(cells[1].frame).toEqual({ col: 1, row: 0 });
    expect(cells[10].frame).toEqual({ col: 0, row: 1 });
  });

  it("assetId lệch: dùng fallback, frame null", () => {
    const cells = timelineCells({ index: makeIndex(7), longAssetId: 8, ttsPart: null, fallback: makeSegments(3) });
    expect(cells).toHaveLength(3);
    expect(cells.every((cell) => cell.frame === null)).toBe(true);
  });

  it("ttsPart quyết định trạng thái ô ước lượng", () => {
    const cells = timelineCells({ index: null, longAssetId: null, ttsPart: { done: 2, total: 5 }, fallback: makeSegments(5) });
    expect(cells.map((cell) => cell.state)).toEqual(["done", "done", "run", "wait", "wait"]);
  });
});
