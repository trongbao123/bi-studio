import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertRendererMatches, bundleBrowserEntry, chromeLaunchOptions, encoderArgs, findChrome } from "./three-browser";

const PROGRAM_FILES_CHROME = path.join("C:/Program Files/Google/Chrome/Application", "chrome.exe");
const MIN_BUNDLE_BYTES = 100_000;
const BUNDLE_TIMEOUT_MS = 60_000;

const onlyExisting = (expected: string) => (file: string) => path.normalize(file) === path.normalize(expected);

describe("tìm Chrome trên Windows", () => {
  it("(a) thấy Chrome ở Program Files", () => {
    const found = findChrome({ PATH: "" }, onlyExisting(PROGRAM_FILES_CHROME), () => "/none");
    expect(path.normalize(found)).toBe(path.normalize(PROGRAM_FILES_CHROME));
  });

  it("(b) chỉ có Chrome trong LOCALAPPDATA thì dùng nó", () => {
    const localApp = "C:/Users/x/AppData/Local";
    const expected = path.join(localApp, "Google/Chrome/Application", "chrome.exe");
    const found = findChrome({ PATH: "", LOCALAPPDATA: localApp }, onlyExisting(expected), () => "/none");
    expect(path.normalize(found)).toBe(path.normalize(expected));
  });

  it("(c) chrome.exe trong PATH thắng Program Files", () => {
    const dirX = path.join("/opt", "tools");
    const expected = path.join(dirX, "chrome.exe");
    const has = new Set([expected, PROGRAM_FILES_CHROME].map((file) => path.normalize(file)));
    const found = findChrome({ PATH: [dirX].join(path.delimiter) }, (file) => has.has(path.normalize(file)), () => "/none");
    expect(path.normalize(found)).toBe(path.normalize(expected));
  });

  it("(d) CHROME_PATH hợp lệ vẫn thắng hết", () => {
    expect(findChrome({ CHROME_PATH: "/x/chrome", PATH: "/usr/bin" }, () => true)).toBe("/x/chrome");
  });
});

describe("tham số ffmpeg", () => {
  it("(e) 25 fps đúng mảng cũ của terrain", () => {
    expect(encoderArgs("o.mp4", 25)).toEqual(["-hide_banner", "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "25", "-i", "-", "-vf", "scale=out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "o.mp4"]);
  });

  it("(e) 30 fps đổi -framerate", () => {
    const args = encoderArgs("o.mp4", 30);
    expect(args.slice(args.indexOf("-framerate"), args.indexOf("-framerate") + 2)).toEqual(["-framerate", "30"]);
  });
});

describe("đóng gói esbuild", () => {
  it("(f) subpath three/examples/jsm đóng gói được", async () => {
    expect((await bundleBrowserEntry("pipeline/fixtures/three-jsm-entry.ts")).length).toBeGreaterThan(MIN_BUNDLE_BYTES);
  }, BUNDLE_TIMEOUT_MS);

  it("(g) entry terrain vẫn đóng gói được", async () => {
    expect((await bundleBrowserEntry("src/lib/scene3d/terrain/entry.ts")).length).toBeGreaterThan(MIN_BUNDLE_BYTES);
  }, BUNDLE_TIMEOUT_MS);
});

describe("chế độ Chrome", () => {
  it("(h) SwiftShader khi không GPU", () => {
    const options = chromeLaunchOptions("/x/chrome", { gpu: false });
    expect(options.headless).toBe(true);
    expect(options.args).toContain("--use-angle=swiftshader");
  });

  it("(h) GPU thật vẫn headless, không cửa sổ", () => {
    const options = chromeLaunchOptions("/x/chrome", { gpu: true });
    expect(options.headless).toBe(true);
    expect(options.args).toContain("--use-angle=d3d11");
    expect(options.args?.join(" ")).not.toMatch(/swiftshader|--window-position/);
  });

  it("(i) đòi GPU mà gặp SwiftShader thì ném", () => {
    expect(() => assertRendererMatches("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))", { gpu: true })).toThrow(/Chrome không dùng GPU/);
    expect(() => assertRendererMatches("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)", { gpu: true })).not.toThrow();
    expect(() => assertRendererMatches("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))", { gpu: false })).not.toThrow();
  });

  it("(i2) đòi GPU mà không biết bộ vẽ (thiếu WEBGL_debug_renderer_info) thì ném", () => {
    expect(() => assertRendererMatches("unknown", { gpu: true })).toThrow(/Chrome không dùng GPU/);
    expect(() => assertRendererMatches("unknown", { gpu: false })).not.toThrow();
  });
});
