import { describe, expect, it } from "vitest";
import { frameTimeSec, transitionPrerollTimes, TRANSITION_AT_SEC, XIANXIA_FPS } from "@/lib/scene3d/xianxia/clip-config";

describe("thời gian khung phim tu tiên", () => {
  it("25 khung/giây", () => {
    expect(XIANXIA_FPS).toBe(25);
  });

  it("khung 25 ở 25 fps là giây thứ 1", () => {
    expect(frameTimeSec(25, 25)).toBe(1);
  });

  it("khung 0 bắt đầu đúng startSec", () => {
    expect(frameTimeSec(0, 25, 6)).toBe(6);
  });

  it("startSec cộng dồn với thời gian khung", () => {
    expect(frameTimeSec(50, 25, 6)).toBe(8);
  });
});

describe("chuyển cảnh trong phim", () => {
  it("chuyển ở giây 1,5", () => {
    expect(TRANSITION_AT_SEC).toBe(1.5);
  });

  it("clip bắt đầu từ 0 không cần vẽ nháp", () => {
    expect(transitionPrerollTimes({ atSec: TRANSITION_AT_SEC, startSec: 0, fps: XIANXIA_FPS })).toEqual([]);
  });

  it("chụp một khung sau mốc chuyển: vẽ nháp đúng các khung của lưới 25 fps từ mốc tới trước khung chụp", () => {
    const times = transitionPrerollTimes({ atSec: TRANSITION_AT_SEC, startSec: 2.5, fps: XIANXIA_FPS });
    expect(times[0]).toBe(frameTimeSec(38, XIANXIA_FPS));
    expect(times.at(-1)).toBe(frameTimeSec(62, XIANXIA_FPS));
    expect(times).toHaveLength(25);
    times.forEach((t) => {
      expect(t).toBeGreaterThanOrEqual(TRANSITION_AT_SEC);
      expect(t).toBeLessThan(2.5);
    });
  });

  it("khung chụp đúng mốc chuyển hoặc trước đó thì không vẽ nháp", () => {
    expect(transitionPrerollTimes({ atSec: 1.5, startSec: 1.5, fps: 25 })).toEqual([]);
    expect(transitionPrerollTimes({ atSec: 1.5, startSec: 1, fps: 25 })).toEqual([]);
  });
});
