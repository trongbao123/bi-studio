import { describe, expect, it } from "vitest";
import { isFullBleedRoute } from "./full-bleed-route";

describe("isFullBleedRoute", () => {
  it("AC-1 xưởng /videos/<id> và màn xưởng cũ /videos/<id>/edit chiếm trọn màn hình", () => {
    expect(isFullBleedRoute({ path: "/videos/12", tab: null })).toBe(true);
    expect(isFullBleedRoute({ path: "/videos/12/", tab: null })).toBe(true);
    expect(isFullBleedRoute({ path: "/videos/12/edit", tab: null })).toBe(true);
  });

  it("AC-5 tab Nâng cao và Đoàn phim giữ khung Studio", () => {
    expect(isFullBleedRoute({ path: "/videos/12", tab: "advanced" })).toBe(false);
    expect(isFullBleedRoute({ path: "/videos/12", tab: "crew" })).toBe(false);
  });

  it("đường dẫn khác giữ khung Studio", () => {
    for (const path of ["/videos", "/videos/abc", "/studio/edit/3", "/videos/12/other", "/stories"]) {
      expect(isFullBleedRoute({ path, tab: null })).toBe(false);
    }
  });
});
