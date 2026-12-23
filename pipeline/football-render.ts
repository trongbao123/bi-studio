import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  FOOTBALL_MUSIC_GAIN,
  FOOTBALL_MUSIC_TRACKS,
  SCENE_PARALLEL,
  SILENT_VOICE_LUFS,
  VOICE_LOUDNORM,
} from "@/lib/football/constants/scene-style.constant";
import { footballSceneIssues } from "@/lib/football/scene-checks";
import type { FootballScriptInput, SceneCue } from "@/lib/football/scene-input";
import { planFootballScenes, spokenSegments, type FootballScene } from "@/lib/football/scenes";
import { measureLufs, pool } from "./ffmpeg";
import { runFootballFfmpeg } from "./football-ffmpeg";
import { FootballQcError } from "./football-qc-error";
import { narrateFootball, vieneuSpeak, type FootballNarration, type FootballSpeak } from "./football-render-voice";
import { renderSceneClip, type SceneClip, type SceneClipRequest } from "./football-scene-render";
import { subtitleIssues } from "./football-scene-svg";
import { footballThumbnail } from "./football-thumbnail";
import { historyAudioArgs } from "./history-audio";
import { machineQc } from "./qc-machine";
import { BURN_TEXT, musicCredit } from "./render";

const MS_PER_SECOND = 1000;
const DAY_DIGITS = -2;
const SCENES_FOLDER = "scenes";
const VOICE_FOLDER = "voice";
const CAPTIONS_OFF = "Phụ đề bị tắt (BURN_TEXT=0), video sẽ không có phụ đề";

/** Yêu cầu dựng một video bản tin. */
export interface FootballRenderRequest {
  /** Kịch bản và dữ liệu FPL. */
  input: FootballScriptInput;
  /** Thư mục làm việc; chạy lại cùng thư mục thì dùng lại giọng và cảnh đã xong. */
  dir: string;
  /** Huỷ thì dừng cả tiến trình con. */
  signal?: AbortSignal;
  /** Bộ đọc; mặc định VieNeu. */
  speak?: FootballSpeak;
  /** Tắt nhạc nền khi cần soát riêng giọng. */
  music?: boolean;
}

/** Số giây từng khâu. */
export interface FootballRenderTimings {
  /** Đọc giọng. */
  voice: number;
  /** Dựng cảnh. */
  scenes: number;
  /** Ghép hình và trộn tiếng. */
  mux: number;
  /** Kiểm tra. */
  qc: number;
  /** Thumbnail. */
  thumbnail: number;
}

/** Video đã qua kiểm tra; chỉ có một video dài, không kèm Short. */
export interface FootballVideo {
  /** File mp4. */
  file: string;
  /** Ảnh thumbnail jpg. */
  thumbnail: string;
  /** Độ dài (giây). */
  seconds: number;
  /** Dòng ghi công nhạc cho mô tả. */
  credits: string;
  /** Bài nhạc đã dùng. */
  musicFiles: string[];
  /** Các cảnh đã dựng. */
  scenes: FootballScene[];
  /** Số cảnh lấy lại từ lượt trước. */
  reusedScenes: number;
  /** Thời gian từng khâu. */
  timings: FootballRenderTimings;
}

interface ScenesRequest {
  scenes: FootballScene[];
  cues: SceneCue[];
  dir: string;
  signal?: AbortSignal;
}

interface Mux {
  clips: string[];
  voice: string;
  seconds: number;
  dir: string;
  musicFiles: string[];
  signal?: AbortSignal;
}

interface Exported {
  file: string;
  seconds: number;
  signal?: AbortSignal;
}

function assertPassed(problems: string[]): void {
  if (problems.length > 0) {
    throw new FootballQcError(problems);
  }
}

async function timed<T>(work: () => Promise<T>): Promise<{ value: T; spent: number }> {
  const startedAt = performance.now();
  const value = await work();
  const spent = (performance.now() - startedAt) / MS_PER_SECOND;

  return { value, spent };
}

async function settleScene(request: SceneClipRequest): Promise<PromiseSettledResult<SceneClip>> {
  const rendering = renderSceneClip(request);
  const [outcome] = await Promise.allSettled([rendering]);

  return outcome;
}

function clipOf(outcome: PromiseSettledResult<SceneClip>): SceneClip {
  if ("reason" in outcome) {
    throw outcome.reason;
  }

  return outcome.value;
}

async function renderAllClips({ scenes, cues, dir, signal }: ScenesRequest): Promise<SceneClip[]> {
  const folder = path.join(dir, SCENES_FOLDER);
  const settle = (scene: FootballScene) => settleScene({ scene, cues, dir: folder, signal });
  const outcomes = await pool(scenes, SCENE_PARALLEL, settle);

  signal?.throwIfAborted();

  return outcomes.map(clipOf);
}

function musicFor(date: string): string {
  const day = Number(date.slice(DAY_DIGITS));
  const track = FOOTBALL_MUSIC_TRACKS[day % FOOTBALL_MUSIC_TRACKS.length];

  return path.resolve(track);
}

async function muxVideo({ clips, voice, seconds, dir, musicFiles, signal }: Mux): Promise<string> {
  const concatFile = path.join(dir, "scenes.txt");
  const picture = path.join(dir, "picture.mp4");
  const loud = path.join(dir, "voice-loud.wav");
  const candidate = path.join(dir, "video.candidate.mp4");
  const entries = clips.map((file) => `file '${file}'`);
  await writeFile(concatFile, entries.join("\n"));
  const join = ["-v", "error", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", picture];
  await runFootballFfmpeg({ args: join, signal });
  const level = ["-v", "error", "-i", voice, "-af", VOICE_LOUDNORM, "-ar", "48000", loud];
  await runFootballFfmpeg({ args: level, signal });
  const music = musicFiles.map((file) => ({ file, start: 0, end: seconds, gain: FOOTBALL_MUSIC_GAIN }));
  const mix = historyAudioArgs({ voice: loud, video: picture, shots: [], seconds, out: candidate, music, effects: [] });
  await runFootballFfmpeg({ args: ["-v", "error", ...mix], signal });

  return candidate;
}

async function videoProblems({ file, seconds, signal }: Exported): Promise<string[]> {
  const scanVideo = async (args: string[]) => {
    const { stdout, stderr } = await runFootballFfmpeg({ args, signal });

    return { frames: stdout, log: stderr };
  };
  const runFfmpegLog = async (args: string[]) => {
    const { stderr } = await runFootballFfmpeg({ args, signal });

    return stderr;
  };
  const report = await machineQc({ file, expectedSeconds: seconds }, { scanVideo, runFfmpegLog });

  return report.problems.map((problem) => problem.note);
}

async function voiceProblems(audio: string): Promise<string[]> {
  const loudness = await measureLufs(audio);
  const silent = loudness === null || loudness < SILENT_VOICE_LUFS;

  return silent ? ["Giọng đọc câm hoặc không đo được độ to"] : [];
}

interface Narrated {
  input: FootballScriptInput;
  narration: FootballNarration;
}

async function planChecked({ input, narration }: Narrated): Promise<{ scenes: FootballScene[]; cues: SceneCue[] }> {
  const { audio, timings } = narration;
  const scenes = planFootballScenes({ input, timings });
  const cues = timings.flatMap((timing) => timing.cues);
  const drawingProblems = footballSceneIssues({ scenes, input });
  const captionProblems = subtitleIssues(cues);
  const soundProblems = await voiceProblems(audio);
  const burnProblems = BURN_TEXT ? [] : [CAPTIONS_OFF];
  assertPassed([...drawingProblems, ...captionProblems, ...burnProblems, ...soundProblems]);

  return { scenes, cues };
}

/**
 * Dựng video bản tin từ kịch bản: giọng đọc, cảnh, phụ đề, nhạc nền, ghép, kiểm tra, thumbnail.
 *
 * @remarks Không chạm DB, không upload. Phải chạy từ gốc repo vì font và nhạc dùng đường dẫn của repo.
 * @throws FootballQcError khi hình, tiếng, phụ đề hay tỉ số không đạt
 * @throws lý do huỷ của `signal`
 */
export async function renderFootballVideo({ input, dir, signal, speak = vieneuSpeak, music = true }: FootballRenderRequest): Promise<FootballVideo> {
  signal?.throwIfAborted();
  const voiceDir = path.join(dir, VOICE_FOLDER);
  const file = path.join(dir, "video.mp4");

  await mkdir(voiceDir, { recursive: true });
  await rm(file, { force: true });

  const texts = spokenSegments(input.segments).map((segment) => segment.text);
  const spoken = await timed(() => narrateFootball({ texts, dir: voiceDir, speak, signal }));
  const narration = spoken.value;
  const { audio, seconds } = narration;
  const { scenes, cues } = await planChecked({ input, narration });
  const rendered = await timed(() => renderAllClips({ scenes, cues, dir, signal }));
  const clips = rendered.value.map((clip) => clip.file);
  const reusedScenes = rendered.value.filter((clip) => clip.reused).length;
  const musicFiles = music ? [musicFor(input.date)] : [];
  const muxed = await timed(() => muxVideo({ clips, voice: audio, seconds, dir, musicFiles, signal }));
  const candidate = muxed.value;
  const checked = await timed(() => videoProblems({ file: candidate, seconds, signal }));
  assertPassed(checked.value);
  const drawn = await timed(() => footballThumbnail({ input, dir, signal }));

  signal?.throwIfAborted();
  await rename(candidate, file);

  const creditLines = musicFiles.map(musicCredit);
  const credits = creditLines.join("\n");
  const stages = { voice: spoken.spent, scenes: rendered.spent, mux: muxed.spent, qc: checked.spent, thumbnail: drawn.spent };

  return { file, thumbnail: drawn.value, seconds, credits, musicFiles, scenes, reusedScenes, timings: stages };
}
