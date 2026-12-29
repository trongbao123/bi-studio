import { describe, expect, it } from "vitest";
import { machineProblems, type VideoMeasure } from "./machine-check";

const GOOD: VideoMeasure = { width: 1920, height: 1080, videoSeconds: 3645.37, audioSeconds: 3645.38, plannedSeconds: 3645.38, longestBlack: 0, longestSilence: 15.5, loudness: -16.5 };

describe("machineProblems", () => {
  it("cho qua số đo thật của tập 2", () => {
    expect(machineProblems(GOOD)).toEqual([]);
  });

  it.each([
    [{ videoSeconds: 3500, audioSeconds: 3500, plannedSeconds: 3500 }, "1 tiếng"],
    [{ audioSeconds: 0 }, "tiếng"],
    [{ height: 720 }, "1920x1080"],
    [{ plannedSeconds: 3700 }, "lệch"],
    [{ longestBlack: 2 }, "khung đen"],
    [{ longestSilence: 21 }, "câm"],
    [{ loudness: -30 }, "LUFS"],
  ])("chặn %o", (patch, message) => {
    expect(machineProblems({ ...GOOD, ...patch }).join()).toContain(message);
  });
});
