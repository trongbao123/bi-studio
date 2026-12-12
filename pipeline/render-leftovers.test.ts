import { describe, expect, it } from "vitest";
import { parseCacheIds, renderCachePrefix } from "./render-leftovers";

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
