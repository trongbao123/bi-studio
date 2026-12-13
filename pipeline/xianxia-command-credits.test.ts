import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dragonCreditLine } from "@/lib/scene3d/xianxia/credits";
import { xianxiaCommand } from "./xianxia-command";

vi.mock("./xianxia-clip", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./xianxia-clip")>()),
  runXianxiaClip: vi.fn(async () => ({ frames: 125, renderer: "fake", totalMs: 1 })),
}));

describe("lệnh xianxiaclip in và ghi dòng ghi công", () => {
  let workDir = "";
  let logged: string[] = [];

  beforeEach(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), "xianxia-credits-"));
    logged = [];
    vi.spyOn(console, "log").mockImplementation((text: unknown) => void logged.push(String(text)));
    process.env.XIANXIA_CLIP_OUT = path.join(workDir, "clip.mp4");
  });

  afterEach(async () => {
    delete process.env.XIANXIA_CLIP_OUT;
    vi.restoreAllMocks();
    await rm(workDir, { recursive: true, force: true });
  });

  it("in dòng ghi công ra console và ghi vào <out>.credits.txt cạnh mp4", async () => {
    await xianxiaCommand("xianxiaclip:tien-canh:5");
    expect(logged).toContain(dragonCreditLine());
    expect(await readFile(path.join(workDir, "clip.mp4.credits.txt"), "utf8")).toBe(`${dragonCreditLine()}\n`);
  });
});
