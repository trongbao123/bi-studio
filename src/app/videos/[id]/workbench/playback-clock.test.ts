import { describe, expect, it } from "vitest";
import { clampSeek, isAudioSegmentFinished, isClockDue, nextFollow } from "./playback-clock";

const SEGMENTS = [{ index: 0, start: 0, end: 10 }, { index: 1, start: 10, end: 20 }, { index: 2, start: 20, end: 30 }];

describe("nextFollow", () => {
  it("AC-14 đang phát và kim sang đoạn khác -> trả đoạn mới", () => {
    expect(nextFollow({ previousIndex: 0, time: 12, segments: SEGMENTS, playing: true })).toBe(1);
  });

  it("AC-14 vẫn trong đoạn đang chọn -> không đổi", () => {
    expect(nextFollow({ previousIndex: 1, time: 15, segments: SEGMENTS, playing: true })).toBeUndefined();
  });

  it("edge 8 tua tay khi đang dừng -> không đổi đoạn chọn", () => {
    expect(nextFollow({ previousIndex: 0, time: 25, segments: SEGMENTS, playing: false })).toBeUndefined();
  });

  it("không có đoạn nào -> không đổi", () => {
    expect(nextFollow({ previousIndex: undefined, time: 5, segments: [], playing: true })).toBeUndefined();
  });

  it("chưa có đoạn chọn mà đang phát -> chọn đoạn chứa kim", () => {
    expect(nextFollow({ previousIndex: undefined, time: 5, segments: SEGMENTS, playing: true })).toBe(0);
  });
});

describe("clampSeek", () => {
  it("AC-13 kẹp trong [0, thời lượng]", () => {
    expect(clampSeek({ time: -3, duration: 100 })).toBe(0);
    expect(clampSeek({ time: 250, duration: 100 })).toBe(100);
    expect(clampSeek({ time: 42.5, duration: 100 })).toBe(42.5);
  });

  it("edge 2 thời lượng 0 hoặc giá trị không hợp lệ -> 0, không NaN", () => {
    expect(clampSeek({ time: 5, duration: 0 })).toBe(0);
    expect(clampSeek({ time: Number.NaN, duration: 100 })).toBe(0);
    expect(clampSeek({ time: 5, duration: Number.NaN })).toBe(0);
  });
});

describe("isClockDue", () => {
  it("cập nhật đồng hồ tối đa 4 lần mỗi giây", () => {
    expect(isClockDue({ lastMs: 1000, nowMs: 1100 })).toBe(false);
    expect(isClockDue({ lastMs: 1000, nowMs: 1250 })).toBe(true);
    expect(isClockDue({ lastMs: 1000, nowMs: 900 })).toBe(true);
  });
});

describe("isAudioSegmentFinished", () => {
  const segment = { index: 1, start: 10, end: 20 };

  it("edge 13 chỉ-audio đang phát tới hết đoạn thì dừng", () => {
    expect(isAudioSegmentFinished({ hasVideo: false, segment, currentTime: 20, paused: false })).toBe(true);
    expect(isAudioSegmentFinished({ hasVideo: false, segment, currentTime: 19.9, paused: false })).toBe(false);
  });

  it("có video thì không giới hạn theo đoạn, đang dừng hoặc không có đoạn thì không báo", () => {
    expect(isAudioSegmentFinished({ hasVideo: true, segment, currentTime: 25, paused: false })).toBe(false);
    expect(isAudioSegmentFinished({ hasVideo: false, segment, currentTime: 25, paused: true })).toBe(false);
    expect(isAudioSegmentFinished({ hasVideo: false, segment: undefined, currentTime: 25, paused: false })).toBe(false);
  });
});
