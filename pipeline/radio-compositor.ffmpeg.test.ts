import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { RADIO_LAYOUT } from "./constants/radio-compositor.constant";
import { duration, ffmpeg, ffmpegBytes, streamSignature } from "./ffmpeg";
import { renderRadioVideo } from "./radio-compositor";

it("AC-3 giữ chân dung bên trái qua đoạn nền dự phòng và đoạn stock, giữ đủ tiếng", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "life-radio-"));
  const portrait = path.join(dir, "narrator.png");
  const fallbackImage = path.join(dir, "fallback.png");
  const audio = path.join(dir, "voice.wav");
  const soundtrack = path.join(dir, "silent-mix.wav");
  const stock = path.join(dir, "stock.mp4");
  const out = path.join(dir, "radio.mp4");
  try {
    await ffmpeg(["-f", "lavfi", "-i", "color=red:s=120x180", "-frames:v", "1", portrait]);
    await ffmpeg(["-f", "lavfi", "-i", "color=blue:s=320x180", "-frames:v", "1", fallbackImage]);
    await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=8", audio]);
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "8", soundtrack]);
    await ffmpeg(["-f", "lavfi", "-i", "color=green:s=320x180:d=2", stock]);
    await renderRadioVideo({
      dir, out, portrait, fallbackImage, soundtrack, channel: "Kể chuyện đời",
      backgrounds: [{ seconds: 1.5 }, { file: stock, seconds: 6.5 }],
      narration: { audio, seconds: 8, cues: [{ start: 0, end: 8, text: "Tôi vẫn nhớ ngày hôm ấy." }] },
    });
    expect(await duration(out)).toBeCloseTo(8, 1);
    expect(await streamSignature(out)).toContain("aac");
    for (const [time, background] of [["0.5", 2], ["7.2", 1]] as const) {
      const frame = await ffmpegBytes(["-ss", time, "-i", out, "-vf", "scale=100:56", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
      const portraitPixel = (30 * 100 + 18) * 3;
      const scenePixel = (30 * 100 + 80) * 3;
      expect(frame[portraitPixel]).toBeGreaterThan(frame[portraitPixel + 2] + 80);
      expect(frame[scenePixel + background]).toBeGreaterThan(frame[scenePixel] + 30);
    }
    const pcm = await ffmpegBytes(["-i", out, "-vn", "-f", "s16le", "-"]);
    expect(pcm.some((byte) => byte !== 0)).toBe(false);
    const sample = async (seconds: string) => ffmpegBytes(["-ss", seconds, "-i", out, "-vf", "scale=480:270",
      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    const visible = await sample("7.2");
    const beforeSubscribe = await sample("3");
    const brightRows = (left: number, top: number, right: number, bottom: number) => {
      const rows = new Set<number>();
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const pixel = (y * 480 + x) * 3;
          if (visible[pixel] > 145 && visible[pixel + 1] > 140 && visible[pixel + 2] > 65) rows.add(y);
        }
      }
      return rows.size;
    };
    const buttonArea = (frame: Buffer) => {
      let area = 0;
      for (let y = 85; y < 180; y++) {
        for (let x = 210; x < 460; x++) {
          const pixel = (y * 480 + x) * 3;
          if (frame[pixel] > 150 && frame[pixel + 1] < 100 && frame[pixel + 2] < 110) area++;
        }
      }
      return area;
    };
    expect(brightRows(183, 0, 480, 43)).toBeGreaterThanOrEqual(19);
    expect(brightRows(183, 43, 480, 85)).toBeGreaterThanOrEqual(21);
    expect(brightRows(20, 200, 460, 264)).toBeGreaterThanOrEqual(14);
    expect(buttonArea(beforeSubscribe)).toBe(0);
    expect(buttonArea(visible)).toBeGreaterThan(1200);
    expect(RADIO_LAYOUT.subscribeAt + RADIO_LAYOUT.subscribeSeconds).toBeLessThanOrEqual(20);
    expect(RADIO_LAYOUT.subscribeSeconds).toBeGreaterThanOrEqual(6);
    expect(RADIO_LAYOUT.subscribeSeconds).toBeLessThanOrEqual(8);
    expect(RADIO_LAYOUT.subscribeEvery).toBe(180);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 60_000);
