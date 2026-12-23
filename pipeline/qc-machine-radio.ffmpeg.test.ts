import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ffmpeg } from "./ffmpeg";
import { machineQc } from "./qc-machine";

const SECONDS = 45;
let dir = "";

async function composite({ name, background }: { name: string; background: string }): Promise<string> {
  const out = path.join(dir, name);
  const moving = "testsrc2=s=320x30:r=5";
  await ffmpeg(["-f", "lavfi", "-i", background, "-f", "lavfi", "-i", moving, "-f", "lavfi", "-i", "sine=frequency=440",
    "-filter_complex", "[0:v][1:v]overlay=0:H-h[v]", "-map", "[v]", "-map", "2:a", "-t", String(SECONDS),
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", out]);

  return out;
}

async function backgroundKinds(file: string) {
  const result = await machineQc({ file, expectedSeconds: SECONDS, radio: true });

  const background = result.problems.filter((problem) => problem.note.startsWith("Nền radio"));

  return background.map((problem) => problem.kind);
}

describe("QC máy vùng nền radio trên ffmpeg thật", { timeout: 120_000 }, () => {
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "radio-bg-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("AC-1 nền treo một khung bị báo đứng hình", async () => {
    const file = await composite({ name: "still.mp4", background: "color=c=0x406080:s=320x180:r=5" });
    expect(await backgroundKinds(file)).toEqual(["freeze"]);
  });

  it("AC-1 nền lặp clip bốn giây không bị báo", async () => {
    const file = await composite({ name: "loop.mp4", background: "color=c=gray:s=320x180:r=5:d=4,noise=alls=60:allf=t,loop=loop=-1:size=20,setpts=N/(5*TB)" });
    expect(await backgroundKinds(file)).toEqual([]);
  });
});
