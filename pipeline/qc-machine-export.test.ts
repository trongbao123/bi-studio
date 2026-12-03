import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { ffmpeg } from "./ffmpeg";
import { machineQc } from "./qc-machine";

it("định vị đoạn phát lặp và khung đứng trên MP4 đã encode", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "qc-motion-"));
  const file = path.join(dir, "export.mp4");
  try {
    await ffmpeg([
      "-f", "lavfi", "-i", "testsrc2=size=128x96:rate=24:d=2",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=8",
      "-filter_complex", "[0:v]loop=loop=2:size=48:start=0,setpts=N/(24*TB),tpad=stop_mode=clone:stop_duration=2[v]",
      "-map", "[v]", "-map", "1:a", "-t", "8", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file,
    ]);
    const report = await machineQc({ file, expectedSeconds: 8 });
    expect(report.pass).toBe(false);
    expect(report.problems.find(p => p.kind === "repeated_motion")?.issue).toMatchObject({ at: 2, until: 6 });
    const freeze = report.problems.find(p => p.kind === "freeze")?.issue;
    expect(freeze?.at).toBeCloseTo(6, 1);
    expect(freeze?.until).toBeCloseTo(8, 1);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
