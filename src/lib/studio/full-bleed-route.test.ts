import { describe, expect, it } from "vitest";
import { isFullBleedRoute, isWorkbenchPath } from "./full-bleed-route";

describe("isFullBleedRoute", () => {
  it("AC-1 xưởng /videos/<id> chiếm trọn màn hình", () => {
    expect(isFullBleedRoute({ path: "/videos/12", tab: null })).toBe(true);
    expect(isFullBleedRoute({ path: "/videos/12/", tab: null })).toBe(true);
  });

  it("AC-2 /videos/<id>/edit đã chuyển hướng nên không còn là màn riêng", () => {
    expect(isFullBleedRoute({ path: "/videos/12/edit", tab: null })).toBe(false);
  });

  it("RV-8 tab lạ vẫn là xưởng; isWorkbenchPath chỉ nhìn đường dẫn", () => {
    expect(isFullBleedRoute({ path: "/videos/12", tab: "xyz" })).toBe(true);
    expect(isWorkbenchPath("/videos/12")).toBe(true);
    expect(isWorkbenchPath("/stories")).toBe(false);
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
