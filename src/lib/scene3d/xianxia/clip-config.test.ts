import { describe, expect, it } from "vitest";
import { frameTimeSec, XIANXIA_FPS } from "@/lib/scene3d/xianxia/clip-config";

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
