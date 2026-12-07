// Âm thanh kênh lịch sử: nhạc sử thi đổi theo đoạn (bối cảnh → hành quân → giao chiến → kết), trống trận và
// tiếng hô ở cảnh đánh nhau, nhạc tự hạ khi có giọng. Trống/tiếng hô tổng hợp bằng ffmpeg — không vướng bản quyền.
// Mood/nhịp (phần thuần) sống ở `src/lib/crew/history-defaults.ts`; file này chỉ thêm phần chọn file nhạc + lệnh ffmpeg.
import path from "node:path";
import type { EdlSfxEvent } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";
import { drumBeats, HISTORY_MUSIC_MOODS, moodOfShot, musicMoodSegments, shoutBeats, type MusicMood } from "@/lib/crew/history-defaults";
import { sfxSource } from "./sfx";
import type { AiTracksByMood } from "./music-tracks";
import { TRUE_PEAK_SAFE_LIMIT } from "./audio-limits";

export { drumBeats, HISTORY_MUSIC_MOODS, moodOfShot, shoutBeats, type MusicMood };

const MUSIC_DIR = path.resolve("pipeline/music");

export type MusicSegment = { file: string; mood: MusicMood; start: number; end: number };
/** Đoạn nhạc theo EDL (`pipeline/history-transitions.ts` dựng từ `Edl.music`) — thêm `gain` Film Editor chọn cho đoạn đó. */
export type EdlMusicPlanSegment = MusicSegment & { gain: number; swellAt?: number[]; dropAt?: number[] };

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

/**
 * Chọn bài trong nhóm theo thứ tự đoạn, để một video không lặp đi lặp lại một bài — dùng cho cả dựng mặc định và EDL.
 * Mood có bài AI đã duyệt thì chỉ xoay vòng bài AI; chưa có thì dùng kho cũ.
 */
export function pickHistoryTrack(mood: string, index: number, aiTracksByMood?: AiTracksByMood): string {
  const historyMood = asHistoryMood(mood);
  const approved = aiTracksByMood?.[historyMood];
  if (approved?.length) return approved[index % approved.length];
  const files = HISTORY_MUSIC_MOODS[historyMood];
  return path.join(MUSIC_DIR, files[index % files.length]);
}

/** Gộp các cảnh liền nhau cùng không khí thành một đoạn nhạc, rồi gắn file bài hát theo thứ tự đoạn. */
export function musicPlan(shots: Shot[], aiTracksByMood?: AiTracksByMood): MusicSegment[] {
  return musicMoodSegments(shots).map((segment, i) => ({ ...segment, file: pickHistoryTrack(segment.mood, i, aiTracksByMood) }));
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

export type HistoryAudioMix = {
  voice: string;
  video: string;
  shots: Shot[];
  seconds: number;
  out: string;
  /** Nhạc/trống/hô đã chọn sẵn (từ EDL, `pipeline/history-transitions.ts`) — bỏ trống thì suy từ `shots` như hành vi cũ. */
  music?: AudioMusicSegment[];
  drums?: number[];
  shouts?: number[];
  generatedSfx?: string | null;
  effects?: EdlSfxEvent[];
};

export const EFFECT_SOURCE: Record<EdlSfxEvent["type"], (index: number) => string> = {
  drum: drumSource,
  shout: (index) => shoutSource(index + 1),
  horn: () => "sine=f=116:d=4:r=48000,lowpass=f=320,afade=t=in:d=0.2",
  fire: (index) => `anoisesrc=c=brown:d=10:r=48000:a=0.35:s=${index + 1},highpass=f=160,tremolo=f=16:d=0.5`,
  water: (index) => `anoisesrc=c=pink:d=10:r=48000:a=0.35:s=${index + 1},lowpass=f=1800,tremolo=f=2:d=0.45`,
  wind: (index) => `anoisesrc=c=pink:d=10:r=48000:a=0.25:s=${index + 1},lowpass=f=500`,
  thunder: (index) => sfxSource("thunder", index),
  impact: (index) => sfxSource("boom", index),
  whoosh: (index) => sfxSource("whoosh", index),
  rain: (index) => `anoisesrc=c=pink:d=10:r=48000:a=0.3:s=${index + 1},highpass=f=1400`,
};

const SWELL_SECONDS = 1.5;
const GAIN_ADJUSTMENT = 0.35;

type AudioMusicSegment = { file: string; start: number; end: number; gain?: number; swellAt?: number[]; dropAt?: number[] };

/** Gain envelope sử dụng mốc tuyệt đối của EDL trên input nhạc đã cắt về đầu đoạn. */
export function musicVolume(segment: AudioMusicSegment): string {
  const { gain = DEFAULT_MUSIC_GAIN, swellAt = [], dropAt = [] } = segment;
  if (!swellAt.length && !dropAt.length) return `volume=${gain}`;
  const envelope = (at: number) => `${GAIN_ADJUSTMENT}*max(0,1-abs(t-${(at - segment.start).toFixed(2)})/${SWELL_SECONDS})`;
  const swells = swellAt.map((at) => `+${envelope(at)}`).join("");
  const drops = dropAt.map((at) => `-${envelope(at)}`).join("");
  return `volume='min(1,max(0,${gain}*(1${swells}${drops})))':eval=frame`;
}

/** Lệnh ffmpeg trộn giọng + nhạc theo đoạn + trống + tiếng hô vào video đã dựng hình. */
export function historyAudioArgs({ voice, video, shots, seconds, out, music: musicOverride, drums: drumsOverride, shouts: shoutsOverride, generatedSfx, effects }: HistoryAudioMix): string[] {
  const music = musicOverride ?? musicPlan(shots);
  const drums = effects ? [] : (drumsOverride ?? drumBeats(shots, seconds));
  const shouts = effects ? [] : (shoutsOverride ?? shoutBeats(shots, seconds));
  const inputs = ["-i", video, "-i", voice];
  music.forEach((segment) => inputs.push("-stream_loop", "-1", "-i", segment.file));
  drums.forEach(() => inputs.push("-f", "lavfi", "-i", drumSource()));
  shouts.forEach((_, i) => inputs.push("-f", "lavfi", "-i", shoutSource(i + 1)));
  if (generatedSfx) inputs.push("-i", generatedSfx);

  effects?.forEach((effect, i) => inputs.push("-f", "lavfi", "-i", EFFECT_SOURCE[effect.type](i)));

  const musicFrom = 2;
  const drumFrom = musicFrom + music.length;
  const shoutFrom = drumFrom + drums.length;
  const delayMs = (at: number) => Math.round(at * 1000);
  const graph: string[] = [];
  graph.push(`[1:a]aformat=sample_rates=48000:channel_layouts=stereo${music.length ? ",asplit=2[vo][duckkey]" : "[vo]"}`);
  music.forEach((segment, i) => {
    const length = Math.max(0.5, segment.end - segment.start);
    graph.push(
      `[${musicFrom + i}:a]atrim=0:${length.toFixed(2)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:d=${MUSIC_FADE},afade=t=out:st=${Math.max(0, length - MUSIC_FADE).toFixed(2)}:d=${MUSIC_FADE},` +
        `${musicVolume(segment)},adelay=${delayMs(segment.start)}|${delayMs(segment.start)}[mu${i}]`,
    );
  });
  if (music.length) graph.push(`${music.map((_, i) => `[mu${i}]`).join("")}amix=inputs=${music.length}:normalize=0[music]`);
  drums.forEach((at, i) => graph.push(`[${drumFrom + i}:a]adelay=${delayMs(at)}|${delayMs(at)},volume=${DRUM_GAIN}[dr${i}]`));
  shouts.forEach((at, i) => graph.push(`[${shoutFrom + i}:a]adelay=${delayMs(at)}|${delayMs(at)},volume=${SHOUT_GAIN}[sh${i}]`));
  effects?.forEach((event, i) => {
    graph.push(`[${shoutFrom + shouts.length + Number(Boolean(generatedSfx)) + i}:a]atrim=duration=${event.duration},adelay=${delayMs(event.at)}:all=1,volume=${event.gain}[fx${i}]`);
  });
  const beats = [...drums.map((_, i) => `[dr${i}]`), ...shouts.map((_, i) => `[sh${i}]`), ...(effects ?? []).map((_, i) => `[fx${i}]`)];
  if (generatedSfx) beats.push(`[${shoutFrom + shouts.length}:a]`);
  const beatsLabel = beats.length ? "[beats]" : "";
  if (beats.length) graph.push(`${beats.join("")}amix=inputs=${beats.length}:normalize=0${beatsLabel}`);
  // Nhạc hạ xuống khi người dẫn nói, rồi lên lại.
  if (music.length) graph.push(`[music][duckkey]sidechaincompress=threshold=${DUCK_THRESHOLD}:ratio=${DUCK_RATIO}:attack=20:release=400[ducked]`);
  const labels = ["[vo]", ...(music.length ? ["[ducked]"] : []), ...(beatsLabel ? [beatsLabel] : [])];
  const mix = labels.length > 1 ? `amix=inputs=${labels.length}:normalize=0,` : "";
  graph.push(`${labels.join("")}${mix}alimiter=limit=${TRUE_PEAK_SAFE_LIMIT}:level=false,aformat=sample_rates=48000[a]`);

  return [
    ...inputs,
    "-filter_complex", graph.join(";"),
    "-map", "0:v", "-map", "[a]",
    "-t", String(seconds),
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
    out,
  ];
}
