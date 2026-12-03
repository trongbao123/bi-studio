import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { duration, ffmpeg, streamSignature } from "./ffmpeg";
import { makeProxy } from "./qc-proxy";

let dir = "";
let source = "";

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "qc-proxy-"));
  source = path.join(dir, "source.mp4");
  // Clip nguồn 20 giây, 720p, có tiếng (sine) — đủ để cắt cửa sổ và kiểm tra bản proxy giữ tiếng.
  await ffmpeg([
    "-f", "lavfi", "-i", "color=c=blue:s=1280x720:d=20:r=25",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=20",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-b:a", "128k",
    "-shortest", source,
  ]);
}, 30_000);

afterEach(() => rm(dir, { recursive: true, force: true }));

describe("makeProxy", () => {
  it("cắt đúng cửa sổ [from,to], hạ xuống 480p và giữ tốc độ khung hình nguồn, vẫn giữ tiếng", async () => {
    const out = path.join(dir, "window-0.mp4");
    const result = await makeProxy(source, out, { from: 5, to: 12 });
    expect(result).toBe(out);
    expect(await duration(out)).toBeCloseTo(7, 0);

    const streams = JSON.parse(await streamSignature(out)) as [string, string, number, number, string, string, number, number][];
    const video = streams.find((s) => s[0] === "video");
    const audio = streams.find((s) => s[0] === "audio");
    expect(video?.[3]).toBe(480);
    expect(video?.[5]).toBe("25/1");
    expect(audio).toBeTruthy();
  }, 30_000);

  it("cửa sổ cuối (to = hết video) cũng cắt đúng độ dài", async () => {
    const out = path.join(dir, "window-last.mp4");
    await makeProxy(source, out, { from: 15, to: 20 });
    expect(await duration(out)).toBeCloseTo(5, 0);
  }, 30_000);
});
