// Âm thanh kênh lịch sử: nhạc sử thi đổi theo đoạn (bối cảnh → hành quân → giao chiến → kết), trống trận và
// tiếng hô ở cảnh đánh nhau, nhạc tự hạ khi có giọng. Trống/tiếng hô tổng hợp bằng ffmpeg — không vướng bản quyền.
// Mood/nhịp (phần thuần) sống ở `src/lib/crew/history-defaults.ts`; file này chỉ thêm phần chọn file nhạc + lệnh ffmpeg.
import path from "node:path";
import type { Shot } from "@/lib/story/storyboard";
import { drumBeats, HISTORY_MUSIC_MOODS, moodOfShot, musicMoodSegments, shoutBeats, type MusicMood } from "@/lib/crew/history-defaults";

export { drumBeats, HISTORY_MUSIC_MOODS, moodOfShot, shoutBeats, type MusicMood };

const MUSIC_DIR = path.resolve("pipeline/music");

export type MusicSegment = { file: string; mood: MusicMood; start: number; end: number };
/** Đoạn nhạc theo EDL (`pipeline/history-transitions.ts` dựng từ `Edl.music`) — thêm `gain` Film Editor chọn cho đoạn đó. */
export type EdlMusicPlanSegment = MusicSegment & { gain: number };

/** Mood mặc định khi Film Editor gửi chuỗi lạ (ngoài biên kênh) — `clampMusic` đã kẹp cho kênh lịch sử nên chỉ là lưới an toàn cuối. */
const FALLBACK_MOOD: MusicMood = "calm";

/**
 * `mood` hợp lệ của kho nhạc lịch sử (`HISTORY_MUSIC_MOODS`) — dùng để kẹp `mood` tự do của `EdlMusicSegment.mood`.
 * Export để `history-transitions.ts:musicPlanFromEdl` gắn ĐÚNG nhãn mood khớp bài hát `pickHistoryTrack` chọn
 * (mood lạ → cả nhãn và bài hát cùng rơi về `FALLBACK_MOOD`, không lệch nhau).
 */
export function asHistoryMood(mood: string): MusicMood {
  return mood in HISTORY_MUSIC_MOODS ? (mood as MusicMood) : FALLBACK_MOOD;
}

/** Chọn bài trong nhóm theo thứ tự đoạn, để một video không lặp đi lặp lại một bài — dùng cho cả dựng mặc định và EDL. */
export function pickHistoryTrack(mood: string, index: number): string {
  const files = HISTORY_MUSIC_MOODS[asHistoryMood(mood)];
  return path.join(MUSIC_DIR, files[index % files.length]);
}

/** Gộp các cảnh liền nhau cùng không khí thành một đoạn nhạc, rồi gắn file bài hát theo thứ tự đoạn. */
export function musicPlan(shots: Shot[]): MusicSegment[] {
  return musicMoodSegments(shots).map((segment, i) => ({ ...segment, file: pickHistoryTrack(segment.mood, i) }));
}

/** Một nhịp trống: sine trầm tắt nhanh + ầm nâu (tổng hợp, không bản quyền). */
const DRUM_HIT_SECONDS = 1.6;
const drumSource = () =>
  `aevalsrc=exprs='0.9*sin(2*PI*58*t)*exp(-7*t)+0.35*sin(2*PI*96*t)*exp(-12*t)':d=${DRUM_HIT_SECONDS}:sample_rate=48000`;

/** Tiếng hô đám đông: nhiễu nâu lọc dải giọng + bao biên độ lên nhanh, tắt chậm (không thành lời — luật không hư cấu). */
const SHOUT_SECONDS = 2.4;
const shoutSource = (seed: number) =>
  `anoisesrc=c=brown:d=${SHOUT_SECONDS}:r=48000:a=0.8:s=${seed},highpass=f=180,lowpass=f=1400,` +
  `volume='min(1,t/0.25)*exp(-1.1*max(0,t-0.5))':eval=frame,tremolo=f=5.5:d=0.35`;

const MUSIC_FADE = 2;
const DEFAULT_MUSIC_GAIN = 0.3;
const DRUM_GAIN = 1.3;
const SHOUT_GAIN = 0.75;
/** Nhạc hạ xuống khi có giọng (ducking). */
const DUCK_RATIO = 6;
const DUCK_THRESHOLD = 0.04;
/**
 * Trần đỉnh mẫu ở bước trộn cuối, để đỉnh âm THỰC (true peak, đo bằng ebur128 `peak=true`) không vượt -1 dBTP
 * (ngưỡng rè của `pipeline/qc-machine.ts`). `alimiter` chặn đỉnh theo MẪU, không phải đỉnh thật giữa 2 mẫu
 * (inter-sample) — đo thật trên video đã đăng: trần mẫu 0,95 (~-0,45 dBFS) vẫn ra đỉnh thật +0,2 dBTP (QC máy
 * chặn). 0,84 (~-1,5 dBFS) chừa đủ dư để đỉnh thật không vượt -1 dBTP (đo lại cũng bằng video đó: -1,5 dBTP).
 * `level=false`: không tự bù tăng lại mức ra (mặc định bật sẽ kéo gần sát trần) — giữ đúng mức giọng đã cân.
 */
const TRUE_PEAK_SAFE_LIMIT = 0.84;

export type HistoryAudioMix = {
  voice: string;
  video: string;
  shots: Shot[];
  seconds: number;
  out: string;
  /** Nhạc/trống/hô đã chọn sẵn (từ EDL, `pipeline/history-transitions.ts`) — bỏ trống thì suy từ `shots` như hành vi cũ. */
  music?: MusicSegment[];
  drums?: number[];
  shouts?: number[];
};

/** Lệnh ffmpeg trộn giọng + nhạc theo đoạn + trống + tiếng hô vào video đã dựng hình. */
export function historyAudioArgs({ voice, video, shots, seconds, out, music: musicOverride, drums: drumsOverride, shouts: shoutsOverride }: HistoryAudioMix): string[] {
  const music = musicOverride ?? musicPlan(shots);
  const drums = drumsOverride ?? drumBeats(shots, seconds);
  const shouts = shoutsOverride ?? shoutBeats(shots, seconds);
  const inputs = ["-i", video, "-i", voice];
  music.forEach((segment) => inputs.push("-stream_loop", "-1", "-i", segment.file));
  drums.forEach(() => inputs.push("-f", "lavfi", "-i", drumSource()));
  shouts.forEach((_, i) => inputs.push("-f", "lavfi", "-i", shoutSource(i + 1)));

  const musicFrom = 2;
  const drumFrom = musicFrom + music.length;
  const shoutFrom = drumFrom + drums.length;
  const delayMs = (at: number) => Math.round(at * 1000);
  const graph: string[] = [];
  graph.push(`[1:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit=2[vo][duckkey]`);
  music.forEach((segment, i) => {
    const length = Math.max(0.5, segment.end - segment.start);
    const gain = (segment as EdlMusicPlanSegment).gain ?? DEFAULT_MUSIC_GAIN;
    graph.push(
      `[${musicFrom + i}:a]atrim=0:${length.toFixed(2)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:d=${MUSIC_FADE},afade=t=out:st=${Math.max(0, length - MUSIC_FADE).toFixed(2)}:d=${MUSIC_FADE},` +
        `adelay=${delayMs(segment.start)}|${delayMs(segment.start)},volume=${gain}[mu${i}]`,
    );
  });
  graph.push(`${music.map((_, i) => `[mu${i}]`).join("")}amix=inputs=${music.length}:normalize=0[music]`);
  drums.forEach((at, i) => graph.push(`[${drumFrom + i}:a]adelay=${delayMs(at)}|${delayMs(at)},volume=${DRUM_GAIN}[dr${i}]`));
  shouts.forEach((at, i) => graph.push(`[${shoutFrom + i}:a]adelay=${delayMs(at)}|${delayMs(at)},volume=${SHOUT_GAIN}[sh${i}]`));
  const beats = [...drums.map((_, i) => `[dr${i}]`), ...shouts.map((_, i) => `[sh${i}]`)];
  const beatsLabel = beats.length ? "[beats]" : "";
  if (beats.length) graph.push(`${beats.join("")}amix=inputs=${beats.length}:normalize=0${beatsLabel}`);
  // Nhạc hạ xuống khi người dẫn nói, rồi lên lại.
  graph.push(`[music][duckkey]sidechaincompress=threshold=${DUCK_THRESHOLD}:ratio=${DUCK_RATIO}:attack=20:release=400[ducked]`);
  graph.push(`[vo][ducked]${beatsLabel}amix=inputs=${beats.length ? 3 : 2}:normalize=0,alimiter=limit=${TRUE_PEAK_SAFE_LIMIT}:level=false,aformat=sample_rates=48000[a]`);

  return [
    ...inputs,
    "-filter_complex", graph.join(";"),
    "-map", "0:v", "-map", "[a]",
    "-t", String(seconds),
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
    out,
  ];
}
