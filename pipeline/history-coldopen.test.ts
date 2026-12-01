import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { TRUE_PEAK_SAFE_LIMIT } from "./audio-limits";
import { ffmpeg, ffmpegLog } from "./ffmpeg";
import { coldOpenAudioGraph, coldOpenShots, renderColdOpen, COLD_OPEN_SECONDS, COLD_OPEN_SHOT_MAX } from "./history-coldopen";
import { parseTruePeak } from "./qc-machine";

const shot = (o: Partial<Shot> & { start: number; end: number }): Shot => ({ kind: "map", from: 0, to: 1, camera: "hold", sfx: [], ...o });
/** Kịch bản 45 phút: 20 cảnh, vài cảnh có giao chiến. */
const many = Array.from({ length: 20 }, (_, i) =>
  shot({ start: i * 5, end: i * 5 + 5, ...(i % 6 === 3 ? { battles: [`Trận ${i}`] } : {}), ...(i % 4 === 2 ? { sfx: ["drum" as const] } : {}) }),
);

describe("mở đầu kiểu trailer", () => {
  it("tổng độ dài nằm trong 30–45 giây, mỗi cảnh ngắn", () => {
    const open = coldOpenShots(many);
    const total = open.reduce((n, s) => n + (s.end - s.start), 0);
    expect(total).toBeGreaterThanOrEqual(COLD_OPEN_SECONDS.min);
    expect(total).toBeLessThanOrEqual(COLD_OPEN_SECONDS.max);
    for (const s of open) expect(s.end - s.start).toBeLessThanOrEqual(COLD_OPEN_SHOT_MAX);
  });

  it("cảnh có giao chiến được chọn trước cảnh thường", () => {
    const open = coldOpenShots(many);
    const battles = many.filter((s) => s.battles?.length).length;
    expect(open.filter((s) => s.battles?.length)).toHaveLength(battles);
  });

  it("giữ đúng thứ tự thời gian của kịch bản", () => {
    const open = coldOpenShots(many);
    for (let i = 1; i < open.length; i++) expect(open[i].from).toBeGreaterThanOrEqual(open[i - 1].from);
  });

  it("các cảnh nối liền nhau từ giây 0", () => {
    const open = coldOpenShots(many);
    expect(open[0].start).toBe(0);
    for (let i = 1; i < open.length; i++) expect(open[i].start).toBeCloseTo(open[i - 1].end, 6);
  });

  it("kịch bản không có cảnh giao chiến nào vẫn đủ 30 giây", () => {
    const calm = Array.from({ length: 20 }, (_, i) => shot({ start: i * 5, end: i * 5 + 5, kind: "art" }));
    const total = coldOpenShots(calm).reduce((n, s) => n + (s.end - s.start), 0);
    expect(total).toBeGreaterThanOrEqual(COLD_OPEN_SECONDS.min);
  });
});

describe("coldOpenAudioGraph — chặn đỉnh ở mức an toàn true peak (dùng chung với history-audio.ts/still.ts)", () => {
  it("chặn đỉnh bằng TRUE_PEAK_SAFE_LIMIT, không tự bù mức ra", () => {
    const graph = coldOpenAudioGraph([0, 0.5, 1.2]);
    expect(graph).toContain(`alimiter=limit=${TRUE_PEAK_SAFE_LIMIT}:level=false`);
    expect(graph).toContain("amix=inputs=3");
  });
});

describe("renderColdOpen (ffmpeg thật) — trống dồn không làm đỉnh âm THỰC của mở đầu vượt ngưỡng rè", () => {
  it("dựng mở đầu từ 2 cảnh màu tổng hợp, 6 nhịp trống dồn mở đầu → true peak ≤ -1 dBTP", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "coldopen-truepeak-"));
    const colors = ["red", "green"];
    const parts = await Promise.all(
      colors.map(async (color, i) => {
        const file = path.join(dir, `scene-${i}.mp4`);
        await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=320x180:d=2:r=25`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", file]);
        return { shot: shot({ start: i, end: i + 1 }), file };
      }),
    );
    const out = path.join(dir, "coldopen.mp4");
    await renderColdOpen({ parts, dir, out });

    const audioLog = await ffmpegLog(["-i", out, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]);
    const truePeak = parseTruePeak(audioLog);
    expect(truePeak).not.toBeNull();
    expect(truePeak!).toBeLessThanOrEqual(-1);
  }, 30_000);
});
