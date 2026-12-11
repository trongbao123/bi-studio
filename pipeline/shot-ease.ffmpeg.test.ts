import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { ffmpeg, ffmpegLog } from "./ffmpeg";
import { shotEase } from "./render";

/** Số khung gần như không đổi so với khung trước (zoompan đứng chờ nhích 1 pixel = khựng). */
async function stalledFrames(file: string) {
  const log = await ffmpegLog(["-i", file, "-vf", "tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"]);
  return [...log.matchAll(/YAVG=([\d.]+)/g)].filter((m) => Number(m[1]) < 0.05).length;
}

it("easing máy ảo không làm zoompan đứng hình ở hai đầu cảnh (QC 'khựng hình' #19)", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "shot-ease-"));
  try {
    const img = path.join(dir, "img.png");
    const out = path.join(dir, "shot.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=800x450:d=1", "-frames:v", "1", img]);
    await ffmpeg(["-loop", "1", "-i", img, "-t", "4", "-vf", `scale=1920:1080,zoompan=z='1+0.12*${shotEase(120)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=960x540:fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", out]);
    expect(await stalledFrames(out)).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 60_000);
