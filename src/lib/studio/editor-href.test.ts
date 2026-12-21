import { describe, expect, it } from "vitest";
import { LEGACY_EDITOR_REDIRECTS } from "./constants/editor-href.constant";
import { legacyEditorHref, legacyEditorRedirect, videoEditorHref } from "./editor-href";

describe("videoEditorHref", () => {
  it("AC-2 Chuyện đời mở thẳng xưởng /videos/[id], kênh khác giữ màn cũ", () => {
    expect(videoEditorHref({ videoId: 42, life: true })).toBe("/videos/42");
    expect(videoEditorHref({ videoId: 42, life: false })).toBe("/studio/edit/42");
  });

  it("AC-1 giữ v, asset, shot theo thứ tự cố định và bỏ tham số trống", () => {
    const query = { shot: "s 1", asset: 625, v: 81 };
    expect(videoEditorHref({ videoId: 42, life: true, query })).toBe("/videos/42?v=81&asset=625&shot=s+1");
    expect(videoEditorHref({ videoId: 42, life: false, query: { asset: 625 } })).toBe("/studio/edit/42?asset=625");
    expect(videoEditorHref({ videoId: 42, life: true, query: {} })).toBe("/videos/42");
  });

  it("AC-7 lối vào màn cũ có cờ legacy để không bị chuyển hướng", () => {
    expect(legacyEditorHref(42)).toBe("/studio/edit/42?legacy=1");
  });
});

describe("legacyEditorRedirect", () => {
  it("AC-1 chuyển video Chuyện đời sang Xưởng phim và giữ v/asset/shot", () => {
    expect(legacyEditorRedirect({ videoId: 7, life: true, search: { v: "81", asset: "81", shot: "a" } }))
      .toBe("/videos/7?v=81&asset=81&shot=a");
    expect(legacyEditorRedirect({ videoId: 7, life: true, search: {} })).toBe("/videos/7");
  });

  it("AC-1 video kênh khác giữ màn cũ", () => {
    expect(legacyEditorRedirect({ videoId: 7, life: false, search: { asset: "81" } })).toBeNull();
  });

  it("AC-7 legacy=1 giữ màn cũ để xử lý nháp, không tạo vòng lặp", () => {
    expect(legacyEditorRedirect({ videoId: 7, life: true, search: { legacy: "1", asset: "81" } })).toBeNull();
  });

  it("bỏ qua tham số lạ, mảng và chuỗi không phải số khi chuyển hướng", () => {
    expect(legacyEditorRedirect({ videoId: 7, life: true, search: { v: ["1", "2"], asset: "abc", shot: "", junk: "x" } }))
      .toBe("/videos/7");
  });
});

describe("LEGACY_EDITOR_REDIRECTS", () => {
  it("AC-2 chỉ có một luật 308: /videos/<số>/edit -> /videos/<số>, query đi qua nguyên vẹn", () => {
    expect(LEGACY_EDITOR_REDIRECTS).toEqual([{ source: "/videos/:id(\\d+)/edit", destination: "/videos/:id", permanent: true }]);
  });
});
