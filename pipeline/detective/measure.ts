import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { duration, ffmpegLog, measureLufs } from "../ffmpeg";
import type { VideoMeasure } from "./machine-check";

const run = promisify(execFile);

const SILENCE_FILTER = "silencedetect=noise=-45dB:duration=3";
const BLACK_FILTER = "scale=320:-2,blackdetect=d=0.3:pix_th=0.05";
const SILENCES = /silence_duration: ([\d.]+)/g;
const BLACKS = /black_duration:([\d.]+)/g;
const STREAM_ENTRIES = "stream=codec_type,width,height,duration";
const STREAM_KIND = { video: "video", audio: "audio" } as const;

interface ProbedStream {
  codec_type: string;
  width?: number;
  height?: number;
  duration?: string;
}

function longest(log: string, pattern: RegExp): number {
  const lengths = [...log.matchAll(pattern)].map(([, seconds]) => Number(seconds));

  const longestSeconds = Math.max(0, ...lengths);

  return longestSeconds;
}

const audioLog = (file: string) => ffmpegLog(["-i", file, "-vn", "-af", SILENCE_FILTER, "-f", "null", "-"], { requireSuccess: true });

/**
 * Đo giọng đã ghép, trước khi vẽ.
 * @param file - file giọng cả tập
 * @returns độ dài và đoạn câm dài nhất
 */
export async function measureVoice(file: string): Promise<Pick<VideoMeasure, "audioSeconds" | "longestSilence">> {
  const [audioSeconds, log] = await Promise.all([duration(file), audioLog(file)]);

  return { audioSeconds, longestSilence: longest(log, SILENCES) };
}

/**
 * Đo video đã ghép bằng cách giải mã toàn bộ hình và tiếng.
 * @param file - video
 * @param plannedSeconds - độ dài theo bản ghép giọng
 * @returns số đo để chấm
 */
export async function measureVideo(file: string, plannedSeconds: number): Promise<VideoMeasure> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", STREAM_ENTRIES, "-of", "json", file]);
  const { streams } = JSON.parse(stdout) as { streams: ProbedStream[] };
  const picture = streams.find((stream) => stream.codec_type === STREAM_KIND.video);
  const sound = streams.find((stream) => stream.codec_type === STREAM_KIND.audio);
  const pictureLog = await ffmpegLog(["-i", file, "-an", "-vf", BLACK_FILTER, "-f", "null", "-"], { requireSuccess: true });
  const soundLog = sound ? await audioLog(file) : "";
  const loudness = await measureLufs(file);

  return {
    width: picture?.width ?? 0, height: picture?.height ?? 0,
    videoSeconds: Number(picture?.duration ?? 0), audioSeconds: Number(sound?.duration ?? 0), plannedSeconds,
    longestBlack: longest(pictureLog, BLACKS), longestSilence: longest(soundLog, SILENCES),
    loudness: loudness ?? Number.NEGATIVE_INFINITY,
  };
}
