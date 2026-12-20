// Producer nhạc AI: gom mọi mood còn thiếu bài của 2 kênh vào MỘT kernel ACE-Step (Kaggle), hậu kỳ từng bài bằng ffmpeg
// (loudness −18 LUFS, đỉnh ≤ −1 dBTP, đuôi crossfade vào đầu để lặp mượt), bài đạt thì đẩy lên Release `music-library`
// và ghi `pending` — chủ kênh nghe duyệt trong Studio rồi render mới dùng. Khuôn theo `sfx-release.ts:warmSfxRelease`.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { addPendingTracks, MUSIC_MOODS, MUSIC_PROMPTS, moodsNeedingTracks, readMusicLibrary, type MusicTrack, recordMusicGeneration } from "@/lib/music-library";
import { duration, ffmpeg, ffmpegLog } from "./ffmpeg";
import { createDataset, deleteDataset, deleteTimedOutKernel, downloadTo, gpuQuota, gpuQueueAvailable, kaggleAuth, kernelOutput, pushKernel, queueTimeoutMinutes, queueTimeoutNotice, recordGpuUsage, waitKernel, type KaggleAuth } from "./kaggle";
import { musicEngine, runMusicOnCpu, type MusicJob } from "./music-cpu";
import { AI_MUSIC_ASSET_PREFIX } from "./music-tracks";
import { GPU_WARNING_RATIO, releaseRepoFor } from "./release-gate";
import { parseIntegratedLufs } from "./still";

const run = promisify(execFile);
const RELEASE_TAG = "music-library";
const ACESTEP_SCRIPT = path.join(process.cwd(), "kaggle/acestep/run.py");
const COMMAND_TIMEOUT_MS = 30_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;
/** Trần số bài mỗi lượt daily: mẻ nhỏ để kernel xong trong hạn, thư viện đầy dần qua các ngày thay vì một lần 24 bài. */
const MAX_TRACKS_PER_RUN = 6;
/** Hạn cứng của kernel (gồm cả xếp hàng GPU); hết hạn mà kernel chưa xong thì không chờ thêm. */
const MUSIC_KERNEL_TIMEOUT_MINUTES = 40;
/** Ngân sách sinh trong kernel: hết ngân sách kernel không nhận bài mới và kết thúc bình thường, nên phần đã sinh vẫn lấy được. */
const MUSIC_KERNEL_BUDGET_MINUTES = 25;
const SECONDS_PER_MINUTE = 60;
/** Dư cho hạn chờ: hơn một chu kỳ poll (20 giây) của `waitKernel` và độ trễ Kaggle đổi trạng thái sau khi kernel xong. */
const WAIT_SLACK_MINUTES = 2;

/** Độ dài mỗi bài sinh: 90 giây (trần của run.py) để life-score ít phải lặp; hậu kỳ đã crossfade đuôi vào đầu nên bài lặp vẫn liền mạch. */
const GENERATED_SECONDS = 90;
const MIN_DURATION_SECONDS = 30;
const TARGET_LUFS = -18;
const LUFS_TOLERANCE = 1;
const MAX_TRUE_PEAK_DB = -1;
/** Đích đỉnh cho loudnorm thấp hơn trần −1 dBTP để bước mã hoá mp3 (có thể nhô đỉnh) vẫn nằm trong trần. */
const MASTER_TRUE_PEAK_DB = -2;
const MASTER_LOUDNESS_RANGE = 11;
const MASTER_MP3_BITRATE = "192k";
const MASTER_SAMPLE_RATE = 44_100;
const CROSSFADE_SECONDS = 2;
/** Đoạn crossfade không dài quá nửa phần thân, để bài ngắn vẫn dựng được. */
const CROSSFADE_BODY_SHARE = 3;
const ID_BYTES = 4;

type MusicShortage = { channel: string; mood: string; count: number };
type MasterRequest = { src: string; out: string };
type KernelRun = { auth: KaggleAuth; dir: string; jobs: readonly MusicJob[] };
type TrackPublish = { job: MusicJob; wav: string; dir: string; repo: string; engine: "kaggle" | "cpu" };
type MasterMeasure = { durationSec: number; lufs: number; truePeak: number };
type LoudnormReading = { input_i: string; input_tp: string; input_lra: string; input_thresh: string; target_offset: string };

/** Bài đạt AC-2 khi đủ dài, độ ồn tích hợp trong −18 ±1 LUFS và đỉnh thật ≤ −1 dBTP; số đo không hữu hạn là loại. */
export function musicTrackPasses({ durationSec, lufs, truePeak }: MasterMeasure): boolean {
  if (![durationSec, lufs, truePeak].every(Number.isFinite)) return false;
  if (durationSec < MIN_DURATION_SECONDS) return false;
  if (Math.abs(lufs - TARGET_LUFS) > LUFS_TOLERANCE) return false;
  return truePeak <= MAX_TRUE_PEAK_DB;
}

/** Đo độ ồn tích hợp và đỉnh thật của file đã mã hoá; không đọc được số thì NaN để `musicTrackPasses` loại. */
async function measureMaster(file: string): Promise<{ lufs: number; truePeak: number }> {
  const log = await ffmpegLog(["-i", file, "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]);
  const peakSection = log.slice(log.lastIndexOf("True peak"));
  const truePeak = /Peak:\s+(-?\d+(?:\.\d+)?) dBFS/.exec(peakSection)?.[1];
  return { lufs: parseIntegratedLufs(log) ?? Number.NaN, truePeak: truePeak === undefined ? Number.NaN : Number(truePeak) };
}

/** Lượt đo thứ nhất của loudnorm (JSON ở cuối stderr); bài im lặng đo ra "-inf" nên ném lỗi để bài bị bỏ. */
async function readLoudnorm(file: string): Promise<LoudnormReading> {
  const log = await ffmpegLog(["-i", file, "-af", `loudnorm=I=${TARGET_LUFS}:TP=${MASTER_TRUE_PEAK_DB}:LRA=${MASTER_LOUDNESS_RANGE}:print_format=json`, "-f", "null", "-"]);
  const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(log)?.[0];
  if (!json) throw new Error("loudnorm không in số đo");
  const reading = JSON.parse(json) as LoudnormReading;
  if (!Number.isFinite(Number(reading.input_i))) throw new Error("bài im lặng, không đo được độ ồn");
  return reading;
}

/** Độ dài đoạn crossfade: mặc định 2 giây, bài ngắn thì thu lại để vẫn còn phần thân. */
function crossfadeSeconds(sourceSeconds: number): number {
  return Math.min(CROSSFADE_SECONDS, sourceSeconds / CROSSFADE_BODY_SHARE);
}

/**
 * Hậu kỳ một bài thô: cắt đầu `fade` giây rồi crossfade đuôi vào chính đoạn đầu đó (vòng lặp liền mạch),
 * loudnorm hai lượt (đo rồi áp, `linear`) về −18 LUFS, mã hoá mp3, rồi đo LẠI file mp3 vì encode có thể nhô đỉnh.
 * Trả số đo thật kể cả khi bài ngắn — việc loại bài thuộc `musicTrackPasses`. Ném khi ffmpeg lỗi hoặc bài im lặng.
 */
export async function masterMusicTrack({ src, out }: MasterRequest): Promise<MasterMeasure> {
  const looped = `${out}.loop.wav`;
  try {
    const fade = crossfadeSeconds(await duration(src));
    const loop = `[0:a]atrim=start=${fade},asetpts=PTS-STARTPTS[body];[0:a]atrim=duration=${fade},asetpts=PTS-STARTPTS[head];[body][head]acrossfade=d=${fade}[loop]`;
    await ffmpeg(["-i", src, "-filter_complex", loop, "-map", "[loop]", looped]);
    const reading = await readLoudnorm(looped);
    const apply = [
      `loudnorm=I=${TARGET_LUFS}:TP=${MASTER_TRUE_PEAK_DB}:LRA=${MASTER_LOUDNESS_RANGE}`,
      `measured_I=${reading.input_i}:measured_TP=${reading.input_tp}:measured_LRA=${reading.input_lra}`,
      `measured_thresh=${reading.input_thresh}:offset=${reading.target_offset}:linear=true`,
    ].join(":");
    await ffmpeg(["-i", looped, "-af", apply, "-ar", String(MASTER_SAMPLE_RATE), "-c:a", "libmp3lame", "-b:a", MASTER_MP3_BITRATE, out]);
    return { durationSec: await duration(out), ...(await measureMaster(out)) };
  } finally {
    await rm(looped, { force: true });
  }
}

/** Repo GitHub chứa Release `music-library`; null khi tính năng tắt hoặc không chạy trên Actions với token. */
function releaseRepo(env: NodeJS.ProcessEnv = process.env): string | null {
  return releaseRepoFor("AI_MUSIC", env);
}

/** GPU tuần còn dư địa cho nhạc (ưu tiên giọng > ảnh > SFX > nhạc): quota đọc được, dưới 70% và hàng chờ chưa tắt. */
async function gpuHasHeadroom(): Promise<boolean> {
  const quota = await gpuQuota();
  if (!quota) return false;
  if (quota.usedSeconds / quota.totalSeconds >= GPU_WARNING_RATIO) return false;
  return gpuQueueAvailable();
}

/** Mood còn thiếu bài của mọi kênh; thư viện đọc lỗi thì kênh đó bị bỏ qua lượt này. */
async function readShortages(): Promise<MusicShortage[]> {
  const shortages: MusicShortage[] = [];
  for (const channel of Object.keys(MUSIC_MOODS)) {
    const tracks = await readMusicLibrary(channel).catch(() => null);
    if (!tracks) continue;
    shortages.push(...moodsNeedingTracks({ channel, tracks }).map(({ mood, count }) => ({ channel, mood, count })));
  }
  return shortages;
}

/** Việc sinh của lượt này: mood thiếu nhiều nhất trước, tổng không quá `MAX_TRACKS_PER_RUN`. */
async function planMusicJobs(): Promise<MusicJob[]> {
  const jobs: MusicJob[] = [];
  const byShortage = (await readShortages()).sort((a, b) => b.count - a.count);
  for (const { channel, mood, count } of byShortage) {
    for (let index = 0; index < count && jobs.length < MAX_TRACKS_PER_RUN; index++) {
      jobs.push({ key: randomBytes(ID_BYTES).toString("hex"), channel, mood, prompt: MUSIC_PROMPTS[channel][mood], seconds: GENERATED_SECONDS });
    }
  }
  return jobs;
}

/** Tải các `music-<key>.wav` kernel đã ra về `dir` — bài nào có thì lấy, bài thiếu hay tải lỗi thì bỏ; lỗi lấy output thì không bài nào. */
async function collectKernelWavs({ auth, dir, kernelSlug, jobs }: KernelRun & { kernelSlug: string }): Promise<Map<string, string>> {
  const wavs = new Map<string, string>();
  const kernelFiles = await kernelOutput(auth, kernelSlug).catch(() => null);
  if (!kernelFiles) return wavs;
  for (const job of jobs) {
    const remote = kernelFiles.files.find((file) => file.fileName === `music-${job.key}.wav`);
    if (!remote) continue;
    const wav = path.join(dir, `music-${job.key}.wav`);
    await downloadTo(remote.url, wav).then(() => wavs.set(job.key, wav), () => undefined);
  }
  return wavs;
}

/**
 * Chạy một kernel cho cả `jobs`, trả key → file wav sinh được (export để livetest chạy đúng đường này, không ghi thư viện). Kernel tự dừng nhận bài mới khi hết ngân sách,
 * nên quá hạn hay lỗi giữa chừng vẫn lấy được phần đã sinh; hàng chờ GPU quá hạn thì không có gì để lấy.
 */
export async function runMusicKernel({ auth, dir, jobs }: KernelRun): Promise<Map<string, string>> {
  const stamp = Date.now();
  const datasetSlug = `mts-music-data-${stamp.toString(36)}`;
  const kernelSlug = `mts-music-run-${stamp.toString(36)}`;
  const jobsFile = path.join(dir, "jobs.json");
  try {
    await writeFile(jobsFile, JSON.stringify({ budget_seconds: MUSIC_KERNEL_BUDGET_MINUTES * SECONDS_PER_MINUTE, items: jobs }));
    await createDataset(auth, { slug: datasetSlug, title: datasetSlug, files: [{ name: "jobs.json", path: jobsFile }] });
    await pushKernel(auth, { slug: kernelSlug, title: kernelSlug, datasetSlug, scriptPath: ACESTEP_SCRIPT, timeoutMinutes: MUSIC_KERNEL_TIMEOUT_MINUTES });
    // Hạn chờ tính từ SAU khi đẩy xong (tạo dataset, dọn kernel mồ côi, thử lại đều ăn thời gian trước đó):
    // hàng chờ GPU tối đa + hạn cứng kernel chạy + dư một chu kỳ poll, để hàng chờ không ăn vào thời gian kernel.
    const deadline = Date.now() + (queueTimeoutMinutes() + MUSIC_KERNEL_TIMEOUT_MINUTES + WAIT_SLACK_MINUTES) * MS_PER_MINUTE;
    const waited = await waitKernel(auth, kernelSlug, { deadline });
    // Quá hạn thật: kernel còn chạy thì xoá để không ăn GPU tiếp; phần kernel đã kịp ghi vẫn được lấy bên dưới.
    if (waited.phase === "timeout") await deleteTimedOutKernel(auth, kernelSlug);
    // Quá hạn hàng chờ = kernel chưa từng chạy, không tính giờ GPU và không có output.
    if (waited.phase === "queue-timeout") {
      console.warn(`⚠ Nhạc AI: ${queueTimeoutNotice(waited.queueMinutes ?? 0, "sinh bằng CPU")}`);
      return new Map();
    }
    // Sổ giờ GPU lỗi (vd DB) chỉ là mất số liệu; không được làm mất bài kernel đã sinh.
    await recordGpuUsage(Math.round((Date.now() - stamp) / MS_PER_SECOND)).catch((error: unknown) => console.warn(`⚠ Nhạc AI: không ghi được giờ GPU: ${error instanceof Error ? error.message : String(error)}`));
    return await collectKernelWavs({ auth, dir, kernelSlug, jobs });
  } finally {
    await deleteDataset(auth, datasetSlug).catch(() => undefined);
  }
}

/** Tạo Release `music-library` nếu chưa có (bản nháp không đánh dấu latest). */
async function ensureRelease(repo: string): Promise<void> {
  const exists = await run("gh", ["release", "view", RELEASE_TAG, "--repo", repo], { timeout: COMMAND_TIMEOUT_MS }).then(() => true, () => false);
  if (exists) return;
  await run("gh", ["release", "create", RELEASE_TAG, "--repo", repo, "--title", "Bi-Studio music library", "--notes", "Nhạc nền ACE-Step đã hậu kỳ, chờ chủ kênh duyệt.", "--latest=false"], { timeout: COMMAND_TIMEOUT_MS });
}

/** Hậu kỳ + kiểm AC-2 + upload một bài; null khi bài hỏng, không đạt hoặc upload lỗi (chỉ bài upload xong mới được ghi pending). */
async function publishTrack({ job, wav, dir, repo, engine }: TrackPublish): Promise<MusicTrack | null> {
  const asset = `${AI_MUSIC_ASSET_PREFIX}${engine}-${job.channel}-${job.mood}-${job.key}.mp3`;
  const file = path.join(dir, asset);
  try {
    const measured = await masterMusicTrack({ src: wav, out: file });
    if (!musicTrackPasses(measured)) return null;
    await run("gh", ["release", "upload", RELEASE_TAG, file, "--repo", repo], { timeout: COMMAND_TIMEOUT_MS });
    return {
      id: job.key, engine, channel: job.channel, mood: job.mood, prompt: job.prompt, asset,
      url: `https://github.com/${repo}/releases/download/${RELEASE_TAG}/${asset}`,
      durationSec: measured.durationSec, lufs: measured.lufs, status: "pending", createdAt: new Date().toISOString(),
    };
  } catch (error) {
    console.warn(`⚠ Nhạc AI: bỏ bài ${asset}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** Ghi bài đã upload vào thư viện, mỗi kênh một lần. */
async function recordPending(tracks: readonly MusicTrack[]): Promise<void> {
  for (const channel of new Set(tracks.map((track) => track.channel))) {
    await addPendingTracks(channel, tracks.filter((track) => track.channel === channel));
  }
}

/** Kaggle (trừ khi `MUSIC_ENGINE=cpu`) → CPU for missing tracks → existing approved/library audio. Generation never blocks daily. */
export async function warmMusicLibrary(): Promise<void> {
  const repo = releaseRepo();
  if (!repo) return;
  const jobs = await planMusicJobs();
  if (!jobs.length) return;
  const dir = await mkdtemp(path.join(tmpdir(), "mts-music-"));
  try {
    const auth = kaggleAuth();
    let wavs = new Map<string, string>();
    if (musicEngine() !== "cpu" && auth && await gpuHasHeadroom().catch(() => false)) {
      wavs = await runMusicKernel({ auth, dir, jobs }).catch(() => new Map<string, string>());
    }
    const engines = new Map([...wavs.keys()].map(key => [key, "kaggle" as "kaggle" | "cpu"]));
    const missing = jobs.filter(job => !wavs.has(job.key));
    if (missing.length) {
      const cpuWavs = await runMusicOnCpu({ dir, jobs: missing }).catch((error: unknown) => {
        console.error(`❌ Nhạc AI: sinh bằng CPU hỏng: ${error instanceof Error ? error.message : String(error)}`);
        return new Map<string, string>();
      });
      for (const [key, file] of cpuWavs) {
        wavs.set(key, file);
        engines.set(key, "cpu");
      }
    }
    const published: MusicTrack[] = [];
    if (wavs.size) {
      await ensureRelease(repo);
      for (const job of jobs) {
        const wav = wavs.get(job.key);
        const engine = engines.get(job.key);
        if (!wav || !engine) continue;
        const track = await publishTrack({ job, wav, dir, repo, engine });
        if (track) published.push(track);
      }
      await recordPending(published);
    }
    await recordMusicGeneration({ engines: [...new Set(published.map(track => track.engine!))], libraryFallback: published.length < jobs.length, createdAt: new Date().toISOString() });
    console.log(`🎼 Nhạc AI: ${published.length}/${jobs.length} bài mới; còn thiếu dùng thư viện hiện có`);
  } catch (error) {
    console.warn(`⚠ Nhạc AI: dùng thư viện hiện có: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
