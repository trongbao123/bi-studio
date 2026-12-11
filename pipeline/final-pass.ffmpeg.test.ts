import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { duration, ffmpeg, ffmpegLog } from "./ffmpeg";
import { finalPassRanges, finalPassSegmentCount, segmentedFinalPass } from "./render";

describe("finalPassRanges / finalPassSegmentCount", () => {
  it("cắt theo giây nguyên, phủ đúng toàn bộ thời lượng", () => {
    expect(finalPassRanges(20, 3)).toEqual([{ start: 0, length: 7 }, { start: 7, length: 7 }, { start: 14, length: 6 }]);
    const r = finalPassRanges(5237.08, 4);
    expect(r.reduce((sum, x) => sum + x.length, 0)).toBeCloseTo(5237.08, 5);
  });
  it("video ngắn 1 lệnh; FINAL_PASS_SEGMENTS=1 tắt; mặc định theo số nhân, trần 8", () => {
    expect(finalPassSegmentCount(300, {}, 4)).toBe(1);
    expect(finalPassSegmentCount(5000, { FINAL_PASS_SEGMENTS: "1" }, 4)).toBe(1);
    expect(finalPassSegmentCount(5000, {}, 4)).toBe(4);
    expect(finalPassSegmentCount(5000, {}, 32)).toBe(8);
  });
});

/** Độ sáng trung bình 1 dải ở mép trên (thanh tiến độ vàng) tại giây `t`. */
async function barWidthAt(file: string, t: number) {
  const log = await ffmpegLog(["-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "crop=iw:12:0:0,signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"]);
  return Number(/YAVG=([\d.]+)/.exec(log)?.[1]);
}

describe("segmentedFinalPass (ffmpeg thật)", () => {
  it("chia 3 đoạn song song: đủ khung như video gốc, thời lượng và thanh tiến độ theo t như 1 lệnh", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "final-pass-"));
    try {
      const silent = path.join(dir, "silent.mp4");
      const audio = path.join(dir, "mix.m4a");
      await ffmpeg(["-f", "lavfi", "-i", "color=c=black:s=320x180:r=30:d=20", "-c:v", "libx264", "-preset", "ultrafast", "-g", "60", silent]);
      await ffmpeg(["-f", "lavfi", "-i", "sine=f=440:d=20", "-c:a", "aac", audio]);
      const vf = "eq=contrast=1.05,drawbox=x=0:y=0:w='iw*t/20':h=12:color=0xFFD23F@0.95:t=fill";
      const split = path.join(dir, "split.mp4");
      const single = path.join(dir, "single.mp4");
      await segmentedFinalPass({ silent, audio, vf, crf: 23, seconds: 20, segments: 3, out: split });
      await ffmpeg(["-i", silent, "-i", audio, "-map", "0:v", "-map", "1:a", "-vf", `${vf},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-c:a", "copy", "-shortest", single]);
      expect(await duration(split)).toBeCloseTo(await duration(single), 1);
      const frames = async (f: string) => (await ffmpegLog(["-i", f, "-map", "0:v", "-f", "null", "-"])).match(/frame=\s*(\d+)/g)?.at(-1);
      // Bản 1 lệnh có thể hụt 1 khung do -shortest theo tiếng; bản chia đoạn phải đủ khung như video câm gốc.
      expect(await frames(split)).toBe(await frames(silent));
      for (const t of [3.5, 12.5, 18.5]) expect(Math.abs((await barWidthAt(split, t)) - (await barWidthAt(single, t)))).toBeLessThan(3);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
