import { describe, expect, it } from "vitest";
import { withoutStaleArtWait } from "./web-work";

const ART_WAIT = "Chờ vẽ ảnh trên trình duyệt: 3 ảnh";

describe("đổi AI vẽ sang nguồn khác", () => {
  it("không còn coi là đang chờ Chrome vẽ, lỗi khác giữ nguyên", () => {
    expect(withoutStaleArtWait({ error: ART_WAIT, isWebPrimary: false })).toBeNull();
    expect(withoutStaleArtWait({ error: ART_WAIT, isWebPrimary: true })).toBe(ART_WAIT);
    expect(withoutStaleArtWait({ error: "ffmpeg lỗi", isWebPrimary: false })).toBe("ffmpeg lỗi");
  });
});
