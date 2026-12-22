import { describe, expect, it } from "vitest";
import { fpsOf, isAmbientEnabled, nextQuality, shouldRenderFrame } from "./ambient-quality";

describe("shouldRenderFrame", () => {
  it("giới hạn ≤30fps: chưa đủ 33ms thì bỏ khung, đủ thì vẽ", () => {
    expect(shouldRenderFrame(1000, 980)).toBe(false);
    expect(shouldRenderFrame(1000, 966)).toBe(true);
  });
});

describe("fpsOf", () => {
  it("45 khung trong 1500ms là 30fps; thời gian 0 thì coi như đủ nhanh", () => {
    expect(fpsOf(45, 1500)).toBe(30);
    expect(fpsOf(45, 0)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("nextQuality", () => {
  it("fps đủ (≥20) giữ nguyên độ phân giải", () => {
    expect(nextQuality({ resolution: 0.5, fps: 28 })).toEqual({ resolution: 0.5, isFrozen: false });
  });

  it("fps thấp (<20) giảm độ phân giải ×0.65 nhưng không dưới mức sàn", () => {
    expect(nextQuality({ resolution: 0.5, fps: 15 }).resolution).toBeCloseTo(0.325, 5);
    expect(nextQuality({ resolution: 0.25, fps: 15 }).resolution).toBe(0.22);
  });

  it("đã ở mức sàn mà fps <12 thì đóng băng; 12–20 thì giữ sàn không đóng băng", () => {
    expect(nextQuality({ resolution: 0.22, fps: 10 })).toEqual({ resolution: 0.22, isFrozen: true });
    expect(nextQuality({ resolution: 0.22, fps: 15 })).toEqual({ resolution: 0.22, isFrozen: false });
  });
});

describe("isAmbientEnabled", () => {
  it("không chạy ở /login, trang công khai, hoặc khi chủ kênh đã tắt nền", () => {
    expect(isAmbientEnabled({ pathname: "/login", isOff: false })).toBe(false);
    expect(isAmbientEnabled({ pathname: "/about", isOff: false })).toBe(false);
    expect(isAmbientEnabled({ pathname: "/", isOff: true })).toBe(false);
  });

  it("chạy ở trang làm việc khi chưa tắt", () => {
    expect(isAmbientEnabled({ pathname: "/", isOff: false })).toBe(true);
    expect(isAmbientEnabled({ pathname: "/studio/analytics", isOff: false })).toBe(true);
  });
});

describe("isAmbientEnabled với xưởng phim", () => {
  it("không chạy ở /videos/<id> (xưởng full-bleed nền đục) nhưng vẫn chạy ở danh sách /videos", () => {
    expect(isAmbientEnabled({ pathname: "/videos/42", isOff: false })).toBe(false);
    expect(isAmbientEnabled({ pathname: "/videos", isOff: false })).toBe(true);
  });
});
