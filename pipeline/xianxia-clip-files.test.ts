import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POSTER_MAX_BYTES, POSTER_QUALITY_STEPS } from "@/lib/scene3d/xianxia/poster";
import { encodePoster, runXianxiaClip } from "./xianxia-clip";

const fakes = vi.hoisted(() => ({
  runFfmpeg: vi.fn<(args: string[]) => Promise<void>>(),
  startEncoder: vi.fn(),
  launch: vi.fn(),
}));

vi.mock("./three-browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./three-browser")>()),
  runFfmpeg: fakes.runFfmpeg,
  startEncoder: fakes.startEncoder,
  bundleBrowserEntry: vi.fn(async () => "bundle"),
  findChrome: () => "chrome",
}));
vi.mock("playwright-core", () => ({ chromium: { launch: fakes.launch } }));

const QUIET = (): void => {};
const OLD_POSTER = "poster cũ còn dùng được";

describe("encodePoster", () => {
  let workDir = "";
  let publicDir = "";

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), "xianxia-work-"));
    publicDir = await mkdtemp(path.join(os.tmpdir(), "xianxia-public-"));
    fakes.runFfmpeg.mockReset();
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
    await rm(publicDir, { recursive: true, force: true });
  });

  const writeSized = (bytesByQuality: readonly number[]) =>
    fakes.runFfmpeg.mockImplementation(async (args) => {
      const quality = Number(args[args.indexOf("-quality") + 1]);
      const bytes = bytesByQuality[POSTER_QUALITY_STEPS.indexOf(quality)];
      await writeFile(args[args.length - 1], Buffer.alloc(bytes, 1));
    });

  it("mức nào cũng quá cỡ: ném lỗi và giữ nguyên poster cũ trong public", async () => {
    const output = path.join(publicDir, "tien-canh.webp");
    await writeFile(output, OLD_POSTER);
    writeSized(POSTER_QUALITY_STEPS.map(() => POSTER_MAX_BYTES + 1));
    await expect(encodePoster({ input: "shot.jpg", output, workDir, log: QUIET })).rejects.toThrow(/quá/);
    expect(await readFile(output, "utf8")).toBe(OLD_POSTER);
    for (const call of fakes.runFfmpeg.mock.calls) expect(call[0][call[0].length - 1].startsWith(workDir)).toBe(true);
  });

  it("có mức vừa cỡ: chép file đạt chuẩn vào public", async () => {
    const output = path.join(publicDir, "tien-canh.webp");
    await writeFile(output, OLD_POSTER);
    writeSized(POSTER_QUALITY_STEPS.map((_, index) => (index === 0 ? POSTER_MAX_BYTES + 1 : POSTER_MAX_BYTES - 1)));
    await encodePoster({ input: "shot.jpg", output, workDir, log: QUIET });
    expect((await stat(output)).size).toBe(POSTER_MAX_BYTES - 1);
  });
});

describe("runXianxiaClip khi lỗi giữa chừng", () => {
  let workDir = "";

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), "xianxia-clip-"));
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it("xoá mp4 dở dang tại opts.out, giữ lỗi gốc và vẫn đóng Chrome", async () => {
    const out = path.join(workDir, "clip.mp4");
    const abort = vi.fn();
    fakes.startEncoder.mockImplementation(() => {
      void writeFile(out, "mp4 dở");
      return { write: vi.fn(), finish: vi.fn(), abort };
    });
    const close = vi.fn(async () => {});
    fakes.launch.mockResolvedValue({
      newPage: async () => {
        await writeFile(out, "mp4 dở");
        throw new Error("không mở được trang");
      },
      close,
    });
    const config = { realm: "tien-canh" as const, seconds: 1, fps: 25, width: 320, height: 180, supersample: 1 };
    await expect(runXianxiaClip(config, { out, gpu: false, log: QUIET })).rejects.toThrow("không mở được trang");
    expect(abort).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(existsSync(out)).toBe(false);
  });
});
