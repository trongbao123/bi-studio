import { describe, expect, it } from "vitest";
import { parseXianxiaShotArg } from "./xianxia-clip";
import { bundleBrowserEntry } from "./three-browser";

const BUNDLE_TIMEOUT_MS = 60_000;
const MIN_BUNDLE_BYTES = 100_000;

describe("parse lệnh xianxiashot", () => {
  it("mặc định 1920x1080, supersample 1", () => {
    expect(parseXianxiaShotArg("xianxiashot:stage:6")).toEqual({ scene: "stage", atSec: 6, width: 1920, height: 1080, supersample: 1 });
  });

  it("nhận 4K và cõi có sẵn", () => {
    expect(parseXianxiaShotArg("xianxiashot:tien-canh:3:3840x2160")).toEqual({ scene: "tien-canh", atSec: 3, width: 3840, height: 2160, supersample: 1 });
  });

  it("giây là số thực", () => {
    expect(parseXianxiaShotArg("xianxiashot:stage:2.5").atSec).toBe(2.5);
  });

  it.each(["xianxiashot:la:6", "xianxiashot:stage:-1", "xianxiashot:stage:601", "xianxiashot:stage:abc", "xianxiashot:stage:6:1921x1080", "xianxiashot:stage:6:100x100", "xianxiashot:stage:6:8000x1080", "xianxiashot:stage", "xianxiashot:stage:6:1920x1080:9"])("%s ném lỗi kèm cú pháp đúng", (arg) => {
    expect(() => parseXianxiaShotArg(arg)).toThrow(/xianxiashot:<scene>:<giây>\[:<W>x<H>\]/);
  });
});

describe("gói trình duyệt xianxia", () => {
  it("entry đóng gói được bằng esbuild (chặn hồi quy alias jsm)", async () => {
    const bundle = await bundleBrowserEntry("src/lib/scene3d/xianxia/entry.ts");
    expect(bundle.length).toBeGreaterThan(MIN_BUNDLE_BYTES);
    expect(bundle).toContain("initXianxia");
  }, BUNDLE_TIMEOUT_MS);
});
