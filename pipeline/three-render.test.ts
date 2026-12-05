import path from "node:path";
import { describe, expect, it } from "vitest";
import { frameCount } from "@/lib/scene3d/terrain/config";
import { ChromeNotFoundError, findChrome, renderTerrainThree, summarizePhases } from "./three-render";

describe("tìm Chrome", () => {
  it("CHROME_PATH sai đường dẫn → lỗi rõ, không đoán tiếp", () => {
    expect(() => findChrome({ CHROME_PATH: "/nonexistent" }, () => false)).toThrow(ChromeNotFoundError);
    expect(() => findChrome({ CHROME_PATH: "/nonexistent" }, () => false)).toThrow(/CHROME_PATH=\/nonexistent/);
  });

  it("CHROME_PATH hợp lệ thắng mọi thứ khác", () => {
    expect(findChrome({ CHROME_PATH: "/x/chrome", PATH: "/usr/bin" }, () => true)).toBe("/x/chrome");
  });

  it("dò PATH theo thứ tự google-chrome trước chromium", () => {
    const has = new Set(["chromium", "google-chrome"].map((name) => path.join("/usr/bin", name)));
    expect(findChrome({ PATH: "/usr/bin" }, (f) => has.has(f))).toBe(path.join("/usr/bin", "google-chrome"));
  });

  it("rơi về Chromium của playwright, không có gì thì ném lỗi rõ", () => {
    expect(findChrome({ PATH: "" }, (f) => f === "/pw/chrome", () => "/pw/chrome")).toBe("/pw/chrome");
    expect(() => findChrome({ PATH: "" }, () => false, () => "/pw/chrome")).toThrow(/Không có Chrome/);
  });
});

describe("dựng three", () => {
  it("CHROME_PATH=/nonexistent → ném ChromeNotFoundError trước khi đụng tới đĩa/ffmpeg (bên gọi lùi 2D)", async () => {
    const saved = process.env.CHROME_PATH;
    process.env.CHROME_PATH = "/nonexistent";
    try {
      await expect(renderTerrainThree({ dir: "/nonexistent-dir", out: "/tmp/never.mp4" })).rejects.toBeInstanceOf(ChromeNotFoundError);
    } finally {
      if (saved === undefined) delete process.env.CHROME_PATH;
      else process.env.CHROME_PATH = saved;
    }
  });

  it("số khung = round(giây × fps)", () => {
    expect(frameCount({ seconds: 5, fps: 25 })).toBe(125);
    expect(frameCount({ seconds: 9.02, fps: 25 })).toBe(226);
  });
});

describe("tóm tắt pha", () => {
  it("p50/p95/mean", () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    const s = summarizePhases({ render: v, encode: [], transfer: [4], ffmpeg: [1, 3] });
    expect(s.render).toEqual({ p50: 50, p95: 95, mean: 50.5 });
    expect(s.encode).toEqual({ p50: 0, p95: 0, mean: 0 });
    expect(s.ffmpeg.mean).toBe(2);
  });
});
