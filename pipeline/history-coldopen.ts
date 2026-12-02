// Mở đầu kiểu trailer 30–45 giây: cắt nhanh các cảnh căng nhất của video, trống dồn, rồi mới vào kể.
// Chủ kênh: "mở truyện bánh cuốn vô" — 30 giây đầu quyết định người xem ở lại hay bỏ đi.
// Phần chọn cảnh (thuần) sống ở `src/lib/crew/history-defaults.ts`; file này chỉ còn phần ffmpeg.
import path from "node:path";
import type { Shot } from "@/lib/story/storyboard";
import { TRUE_PEAK_SAFE_LIMIT } from "./audio-limits";
import { ffmpeg } from "./ffmpeg";
import { drumBeats } from "./history-audio";
import { coldOpenShots, COLD_OPEN_SECONDS, COLD_OPEN_SHOT_MAX } from "@/lib/crew/history-defaults";

export { coldOpenShots, COLD_OPEN_SECONDS, COLD_OPEN_SHOT_MAX };

const MS_PER_SECOND = 1000;
/** 1 nhịp trống (sine trầm tắt nhanh) để chồng vào mốc `beats`. */
const DRUM_HIT_SECONDS = 1.6;
const DRUM_GAIN = 1.4;

export type ColdOpenRender = {
  /** Cảnh mở đầu (đã cắt ngắn) kèm file video gốc của từng cảnh. */
  parts: { shot: Shot; file: string }[];
  dir: string;
  out: string;
};

/** Nguồn 1 nhịp trống dồn — tổng hợp bằng ffmpeg (lavfi), không vướng bản quyền. */
const drumSource = () => `aevalsrc=exprs='0.9*sin(2*PI*58*t)*exp(-7*t)':d=${DRUM_HIT_SECONDS}:sample_rate=48000`;

/**
 * Bộ lọc trộn trống dồn vào track im lặng (input 0): mỗi nhịp `beats` (giây) chồng 1 input trống theo
 * `drumSource`, rồi chặn đỉnh ở `TRUE_PEAK_SAFE_LIMIT` — CÙNG mức với `history-audio.ts`/`still.ts` (mở đầu
 * trailer được copy-concat thẳng vào video chính nên đỉnh âm của nó cũng tính vào true peak cả file).
 * `level=false`: không tự bù tăng mức ra.
 */
export function coldOpenAudioGraph(beats: number[]): string {
  const labels = beats.map((at, i) => `[${i + 1}:a]adelay=${Math.round(at * MS_PER_SECOND)}|${Math.round(at * MS_PER_SECOND)},volume=${DRUM_GAIN}[d${i}]`);
  return `${labels.join(";")};${beats.map((_, i) => `[d${i}]`).join("")}amix=inputs=${beats.length}:normalize=0,alimiter=limit=${TRUE_PEAK_SAFE_LIMIT}:level=false[a]`;
}

/** Ghép phần mở đầu: cắt mỗi cảnh lấy đoạn giữa, nối cắt thẳng, chồng trống dồn. */
export async function renderColdOpen({ parts, dir, out }: ColdOpenRender) {
  const clips: string[] = [];
  for (const [i, part] of parts.entries()) {
    const seconds = part.shot.end - part.shot.start;
    const clip = path.join(dir, `open-${i}.mp4`);
    // Lấy đoạn giữa cảnh gốc (chỗ hình đã hiện rõ), bỏ phần mở đầu còn đang dựng.
    await ffmpeg(["-ss", "0.8", "-i", part.file, "-t", String(seconds), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", clip]);
    clips.push(clip);
  }
  const concatFile = path.join(dir, "open-list.txt");
  const { writeFile } = await import("node:fs/promises");
  await writeFile(concatFile, clips.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n"));
  const silent = path.join(dir, "open-silent.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", silent]);
  const seconds = parts.reduce((n, p) => n + (p.shot.end - p.shot.start), 0);
  const beats = drumBeats(parts.map((p) => p.shot), seconds);
  const drumInputs = beats.flatMap(() => ["-f", "lavfi", "-i", drumSource()]);
  await ffmpeg(["-i", silent, ...drumInputs, "-filter_complex", coldOpenAudioGraph(beats), "-map", "0:v", "-map", "[a]", "-t", String(seconds), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", out]);
}
