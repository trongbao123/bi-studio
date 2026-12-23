import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FOOTBALL_CUE_CHARS, FOOTBALL_VOICE_TEMPO } from "@/lib/football/constants/scene-style.constant";
import type { SegmentTiming } from "@/lib/football/scene-input";
import { runFootballFfmpeg } from "./football-ffmpeg";
import { narrate, ttsChunks, type Narration } from "./render";
import { stopVieneu, VIENEU_PREFIX, VIENEU_VOICE_HISTORY } from "./tts-vieneu";

const KEY_LENGTH = 16;
const SAMPLE_RATE = "24000";

/** Đọc một đoạn lời thành âm thanh và phụ đề (mốc tính từ đầu đoạn). */
export type FootballSpeak = (request: { text: string; dir: string; signal?: AbortSignal }) => Promise<Narration>;

/** Giọng đọc cả bản tin và mốc từng đoạn. */
export interface FootballNarration {
  /** File giọng nối liền. */
  audio: string;
  /** Tổng số giây. */
  seconds: number;
  /** Mốc từng đoạn. */
  timings: SegmentTiming[];
}

interface NarrationRequest {
  texts: string[];
  dir: string;
  speak: FootballSpeak;
  signal?: AbortSignal;
}

interface SpokenParts {
  parts: Narration[];
  dir: string;
  signal?: AbortSignal;
}

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, KEY_LENGTH);

function placedAt({ part, start }: { part: Narration; start: number }): SegmentTiming {
  const cues = part.cues.map((cue) => ({ start: start + cue.start, end: start + cue.end, text: cue.text }));
  const end = start + part.seconds;

  return { start, end, cues };
}

function timingsOf(parts: Narration[]): SegmentTiming[] {
  const timings: SegmentTiming[] = [];
  for (const part of parts) {
    const start = timings.at(-1)?.end ?? 0;
    const timing = placedAt({ part, start });
    timings.push(timing);
  }

  return timings;
}

async function joinNarrations({ parts, dir, signal }: SpokenParts): Promise<FootballNarration> {
  const concatFile = path.join(dir, "voice.txt");
  const audio = path.join(dir, "voice.wav");
  const entries = parts.map((part) => `file '${part.audio}'`);
  await writeFile(concatFile, entries.join("\n"));
  const args = ["-v", "error", "-f", "concat", "-safe", "0", "-i", concatFile, "-ar", SAMPLE_RATE, "-ac", "1", "-c:a", "pcm_s16le", audio];
  await runFootballFfmpeg({ args, signal });
  const timings = timingsOf(parts);
  const seconds = timings.at(-1)?.end ?? 0;

  return { audio, seconds, timings };
}

/**
 * Giọng VieNeu có sẵn của repo. Mỗi khúc đọc một thư mục theo nội dung nên chạy lại dùng lại được,
 * và huỷ có hiệu lực giữa hai khúc.
 */
export const vieneuSpeak: FootballSpeak = async ({ text, dir, signal }) => {
  const voice = `${VIENEU_PREFIX}${VIENEU_VOICE_HISTORY}`;
  const parts: Narration[] = [];
  for (const chunk of ttsChunks(text)) {
    signal?.throwIfAborted();
    const said = chunk.join(" ");
    const identity = `${voice}|${said}`;
    const folder = path.join(dir, hashOf(identity));
    await mkdir(folder, { recursive: true });
    const part = await narrate(said, folder, voice, undefined, FOOTBALL_CUE_CHARS, FOOTBALL_VOICE_TEMPO);
    parts.push(part);
  }

  const { audio, seconds, timings } = await joinNarrations({ parts, dir, signal });
  const cues = timings.flatMap((timing) => timing.cues);

  return { audio, seconds, cues };
};

/**
 * Đọc lần lượt từng đoạn để có mốc chính xác của đoạn.
 *
 * @remarks Huỷ thì tắt tiến trình VieNeu ngay.
 * @throws lý do huỷ của `signal`, hoặc lỗi của bộ đọc
 */
export async function narrateFootball({ texts, dir, speak: readAloud, signal }: NarrationRequest): Promise<FootballNarration> {
  const stop = () => stopVieneu();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const parts: Narration[] = [];
    for (const text of texts) {
      signal?.throwIfAborted();
      const folder = path.join(dir, hashOf(text));
      await mkdir(folder, { recursive: true });
      const part = await readAloud({ text, dir: folder, signal });
      parts.push(part);
    }

    return await joinNarrations({ parts, dir, signal });
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener("abort", stop);
    stopVieneu();
  }
}
