import { describe, expect, it } from "vitest";
import { imageCaption, startPlayback } from "./media-state";

describe("ảnh và trình phát lỗi", () => {
  it("AC-8 [YC-1] ảnh tải lỗi không ghi Xong", () => {
    expect(imageCaption({ isDrawn: true, isBroken: true })).toBe("Chưa tải được ảnh");
    expect(imageCaption({ isDrawn: true, isBroken: false })).toBe("Xong");
    expect(imageCaption({ isDrawn: false, isBroken: false })).toBeNull();
  });

  it("AC-9 [YC-1] play bị từ chối thì trả false, không ném", async () => {
    await expect(startPlayback({ play: () => Promise.reject(new Error("NotSupportedError")) })).resolves.toBe(false);
    await expect(startPlayback({ play: () => Promise.resolve() })).resolves.toBe(true);
  });
});
