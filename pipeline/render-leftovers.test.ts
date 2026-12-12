import { describe, expect, it } from "vitest";
import { isReleaseNotFound, parseCacheIds, renderCachePrefix } from "./render-leftovers";

describe("renderCachePrefix — khớp khoá cache của render.yml (render-<video_id>-<run_id>)", () => {
  it("có dấu gạch cuối để video #1 không quét cache của video #10", () => {
    expect(renderCachePrefix(1)).toBe("render-1-");
    expect("render-10-998".startsWith(renderCachePrefix(1))).toBe(false);
    expect("render-1-998".startsWith(renderCachePrefix(1))).toBe(true);
  });
});

describe("parseCacheIds", () => {
  it("lấy id từ JSON của `gh cache list --json id`", () => {
    expect(parseCacheIds('[{"id":5},{"id":9}]')).toEqual([5, 9]);
  });
  it("rỗng, không phải mảng hoặc id rác thì trả mảng rỗng/bỏ qua", () => {
    expect(parseCacheIds("")).toEqual([]);
    expect(parseCacheIds("{}")).toEqual([]);
    expect(parseCacheIds('[{"id":"x"},{"id":3}]')).toEqual([3]);
  });
});

describe("isReleaseNotFound — chỉ 'release không tồn tại' mới được bỏ qua", () => {
  it("nhận ra thông báo not found của gh", () => {
    expect(isReleaseNotFound("release not found")).toBe(true);
    expect(isReleaseNotFound("HTTP 404: Not Found (https://api.github.com/repos/o/r/releases/tags/video-1)")).toBe(true);
  });
  it("lỗi mạng, 5xx, quyền → không phải not found (phải ném lỗi)", () => {
    expect(isReleaseNotFound("HTTP 502: Bad Gateway")).toBe(false);
    expect(isReleaseNotFound("error connecting to api.github.com")).toBe(false);
    expect(isReleaseNotFound("HTTP 403: Resource not accessible by integration")).toBe(false);
    expect(isReleaseNotFound("")).toBe(false);
  });
});
