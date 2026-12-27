import { expect, it } from "vitest";
import { ffmpegAbortable } from "./ffmpeg";

it("AC-18 [YC-1] huỷ tín hiệu thì tiến trình ffmpeg bị giết ngay", async () => {
  const controller = new AbortController();
  const started = Date.now();
  setTimeout(() => controller.abort(), 200);

  const endless = ["-re", "-f", "lavfi", "-i", "color=black:s=64x64", "-t", "600", "-f", "null", "-"];
  await expect(ffmpegAbortable({ args: endless, signal: controller.signal, lowPriority: true })).rejects.toThrow();

  expect(Date.now() - started).toBeLessThan(5000);
}, 20_000);
