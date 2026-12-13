// Dựng video dài trên Kaggle GPU (RENDER_ENGINE=kaggle): ảnh + tiếng đã trộn + dòng thời gian → kernel `kaggle/render/run.py`
// (torch tự sinh khung, NVENC mã hoá) → tải video.mp4 về. Kernel KHÔNG chứa secret; dataset private, xoá sau khi xong.
// Lỗi/quá hạn chờ → ném RenderKaggleError; buildVideo quyết định rơi về đường ffmpeg CPU hay xếp video về `queued`.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { duration } from "./ffmpeg";
import { channelRenderLimit } from "./render-limits";
import { gpuMinutes } from "./i2v-plan";
import { createDataset, deleteDataset, downloadTo, gpuQuota, kaggleAuth, kernelOutput, pushKernel, queueTimeoutNotice, recordGpuUsage, waitKernel, type KaggleAuth } from "./kaggle";
import { shrinkBitrate } from "./release";
import { FPS, ZOOM, type Timeline } from "./render-timeline";
import { quotaAllows } from "./tts-kaggle";
import { karaokeWords, type Cue } from "./text";

const run = promisify(execFile);

export type RenderEngine = "local" | "kaggle";

/** `RENDER_ENGINE` (biến repo): local (mặc định) | kaggle. Giá trị lạ → local. */
export function renderEngine(env: Record<string, string | undefined> = process.env): RenderEngine {
  return env.RENDER_ENGINE?.trim().toLowerCase() === "kaggle" ? "kaggle" : "local";
}

/** Dưới ngưỡng này video quá ngắn để đáng đẩy Kaggle (cold-open, Short vẫn dựng bằng ffmpeg tại chỗ). */
export const MIN_KAGGLE_SECONDS = 300;

export type KaggleRenderGate = { engine: RenderEngine; parallax: boolean; hasClips: boolean; seconds: number; hook: boolean; progressBar: boolean };

/** Video này đi đường Kaggle không: chỉ video dài thường (không parallax, không clip động, không chữ hook/thanh tiến độ của Short). */
export function shouldRenderOnKaggle(gate: KaggleRenderGate): boolean {
  return gate.engine === "kaggle" && !gate.parallax && !gate.hasClips && !gate.hook && !gate.progressBar && gate.seconds >= MIN_KAGGLE_SECONDS;
}

/**
 * Kaggle lỗi thì được dựng lại bằng ffmpeg tại chỗ không: máy tự dựng (self-hosted, hoặc chạy tay ngoài GitHub Actions) hoặc đặt
 * RENDER_FALLBACK=local. Runner GitHub (2 vCPU) dựng 90 phút ~400 phút > timeout → trả false để video về `queued`.
 */
export function renderFallbackLocal(env: Record<string, string | undefined> = process.env): boolean {
  if (channelRenderLimit(env.RENDER_PER_CHANNEL ?? "") > 1 || env.RENDER_FALLBACK?.trim().toLowerCase() === "local") return true;
  return env.GITHUB_ACTIONS !== "true" || env.RUNNER_ENVIRONMENT === "self-hosted";
}

/** Kaggle không dựng ra được video dùng được (quota, đẩy/chạy kernel lỗi, quá hạn chờ, lệch thời lượng) — người gọi chọn dựng tại chỗ hay xếp hàng. */
export class RenderKaggleError extends Error {}

const MAX_BITRATE_BPS = 5_000_000;
/** Bitrate video (bit/giây): trần 5 Mbps như pass cuối cũ; video dài thì hạ theo shrinkBitrate để file ≤ ~1,8 GB (bỏ fitForRelease). */
export const videoBitrate = (seconds: number) => Math.min(MAX_BITRATE_BPS, shrinkBitrate(seconds));

/** Đo thực tế 1/12/2026 (2×T4): ~160 khung/giây khi dùng cả 2 GPU (88 với 1 GPU), ~75 giây cố định; ước thận trọng hơn số đo. */
const KERNEL_OVERHEAD_SECONDS = 360;
const ESTIMATED_FPS = 130;
const MS_PER_MINUTE = 60_000;
const MIN_TIMEOUT_MINUTES = 60;
const MAX_TIMEOUT_MINUTES = 300;
const DEFAULT_MAX_WAIT_MINUTES = 60;
const WAIT_POLL_MS = 20_000;
/** Lệch thời lượng cho phép giữa video Kaggle dựng và giọng đọc (giây). */
export const MAX_DURATION_DRIFT_SECONDS = 1.5;
const KERNEL_SCRIPT = path.join(process.cwd(), "kaggle/render/run.py");
const SUBTITLES_SCRIPT = path.join(process.cwd(), "kaggle/render/subtitles.py");
const SESSION_FILE = "kaggle-render.json";
const UPSCALE = 2;
const TITLE_CARD_SECONDS = 5;
const TAR_MAX_BUFFER_BYTES = 1 << 24;
/** Chờ thêm sau hạn kernel trước khi bỏ cuộc (phút). */
const WAIT_SLACK_MINUTES = 15;
const MS_PER_SECOND = 1000;
const BYTES_PER_MEGABYTE = 1e6;

/** Phút GPU ước cho `frames` khung (gồm thời gian cố định). */
export function estimateRenderMinutes(frames: number): number {
  return gpuMinutes(frames / ESTIMATED_FPS + KERNEL_OVERHEAD_SECONDS);
}

/** Hạn kernel (phút): gấp đôi ước tính, nằm trong [60, 300]. */
export function renderTimeoutMinutes(frames: number): number {
  return Math.min(MAX_TIMEOUT_MINUTES, Math.max(MIN_TIMEOUT_MINUTES, estimateRenderMinutes(frames) * 2));
}

/** Tối đa chờ kernel (phút) — `RENDER_KAGGLE_MAX_WAIT_MINUTES`, mặc định 60. */
export function maxWaitMinutes(env: Record<string, string | undefined> = process.env): number {
  const minutes = Number(env.RENDER_KAGGLE_MAX_WAIT_MINUTES);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_MAX_WAIT_MINUTES;
}

export type RenderManifestInput = {
  width: number;
  height: number;
  timeline: Timeline;
  cues: Cue[];
  /** false = không đốt phụ đề/thẻ tên (BURN_TEXT=0). */
  burnText: boolean;
  fontSize: number;
  marginV: number;
  titleCard?: { text: string; start: number; fontSize: number };
  /** Hệ số crop đáy ảnh để bỏ logo Pollinations (0,93) hoặc 1. */
  logoCrop: number;
  sharpen: boolean;
  vignette: boolean;
  seconds: number;
};

/** Nội dung `manifest.json` trong dataset — run.py đọc đúng các khoá này. */
export function buildRenderManifest(o: RenderManifestInput) {
  return {
    version: 1,
    w: o.width,
    h: o.height,
    fps: FPS,
    upscale: UPSCALE,
    // Hằng số zoom mặc định (không EDL) — `o.timeline.shots[].zoom` mới là giá trị kernel dùng cho TỪNG cảnh
    // (Film Editor, kênh chuyện đời); giữ field này để manifest cũ (chưa có EDL) không đổi hình dạng.
    zoom: ZOOM,
    logoCrop: o.logoCrop,
    sharpen: o.sharpen,
    vignette: o.vignette,
    font: "font.ttf",
    audio: "mix.m4a",
    videoBitrate: videoBitrate(o.seconds),
    timeline: o.timeline,
    subtitle: { fontSize: o.fontSize, marginV: o.marginV },
    cues: o.burnText ? o.cues.map((c) => ({ start: c.start, end: c.end, words: karaokeWords(c.text.replace(/\n/g, " "), c.end - c.start).map((w) => [w.word, w.cs]) })) : [],
    titleCard: o.burnText && o.titleCard ? { ...o.titleCard, seconds: TITLE_CARD_SECONDS } : null,
  };
}

export type RenderManifest = ReturnType<typeof buildRenderManifest>;

/** Phiên đã đẩy lên Kaggle (`dir/kaggle-render.json`): chạy lại dùng tiếp kernel thay vì đốt GPU lần nữa. */
export type KaggleRenderSession = {
  kernelSlug: string;
  datasetSlug: string;
  kernelUrl: string;
  startedAt: number;
  timeoutMinutes: number;
  fingerprint: string;
  /** "expired" = kernel bị xoá vì hàng chờ GPU quá hạn (AC-1) — KHÔNG dùng lại, nhưng KHÔNG tính vào `attempts`
   *  (hàng chờ GPU là tình trạng hạ tầng, không phải lượt dựng lỗi). */
  state: "pending" | "done" | "failed" | "expired";
  /** Số kernel đã đẩy cho cùng bộ ảnh + tiếng: lần hai vẫn lỗi thì thôi, không đốt thêm GPU. */
  attempts: number;
};

/** Số kernel tối đa cho cùng một video (kernel lỗi thì thử đúng 1 lần nữa). */
const MAX_ATTEMPTS = 2;

export type KaggleRenderRequest = {
  dir: string;
  /** Thư mục + file đầu ra (video.mp4 cuối cùng, đã ghép tiếng). */
  out: string;
  manifest: RenderManifest;
  /** Chỉ số ảnh → file jpg đã vẽ. */
  imageFiles: Map<number, string>;
  /** Tiếng đã trộn (giọng + nhạc + hiệu ứng) m4a. */
  audioFile: string;
  fontFile: string;
  /** Giây giọng đọc: video dựng ra phải lệch ≤ MAX_DURATION_DRIFT_SECONDS. */
  seconds: number;
  log?: (text: string) => void;
};

export type KaggleRenderOutcome = { gpuSeconds: number; kernelUrl: string; megabytes: number; drift: number };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function readSession(dir: string): Promise<KaggleRenderSession | null> {
  try {
    return JSON.parse(await readFile(path.join(dir, SESSION_FILE), "utf8")) as KaggleRenderSession;
  } catch {
    return null;
  }
}

const writeSession = (dir: string, session: KaggleRenderSession) => writeFile(path.join(dir, SESSION_FILE), JSON.stringify(session));

async function fingerprintOf(req: KaggleRenderRequest): Promise<string> {
  const sizes = await Promise.all([...req.imageFiles.values(), req.audioFile].map(async (f) => (await stat(f)).size));
  return createHash("sha1").update(JSON.stringify([req.manifest, [...req.imageFiles.keys()], sizes])).digest("hex");
}

/** Gói ảnh thành 1 tar (tên `img-<chỉ số>.jpg`) — dataset ít file hơn, tên không phụ thuộc đường dẫn máy. */
async function packImages(req: KaggleRenderRequest, tarFile: string): Promise<void> {
  const stage = `${tarFile}.stage`;
  await mkdir(path.join(stage, "images"), { recursive: true });
  const { symlink, rm } = await import("node:fs/promises");
  for (const [index, file] of req.imageFiles) {
    const link = path.join(stage, "images", `img-${index}.jpg`);
    await rm(link, { force: true });
    await symlink(path.resolve(file), link);
  }
  await run("tar", ["-chf", tarFile, "-C", path.join(stage, "images"), "."], { maxBuffer: TAR_MAX_BUFFER_BYTES });
  await rm(stage, { recursive: true, force: true });
}

type PushSessionRequest = { auth: KaggleAuth; req: KaggleRenderRequest; fingerprint: string; attempts: number };

async function pushSession(o: PushSessionRequest): Promise<KaggleRenderSession> {
  const { auth, req, fingerprint, attempts } = o;
  const frames = req.manifest.timeline.totalFrames;
  const estimated = estimateRenderMinutes(frames);
  if (!quotaAllows(await gpuQuota(), estimated)) throw new RenderKaggleError(`quota GPU Kaggle không đủ cho ~${estimated} phút`);
  const stamp = Date.now();
  const datasetSlug = `mts-render-data-${stamp.toString(36)}`;
  const kernelSlug = `mts-render-run-${stamp.toString(36)}`;
  const manifestFile = path.join(req.dir, `kaggle-render-manifest-${stamp}.json`);
  const tarFile = path.join(req.dir, `kaggle-render-images-${stamp}.tar`);
  try {
    await writeFile(manifestFile, JSON.stringify(req.manifest));
    await packImages(req, tarFile);
    req.log?.(`Đẩy ${req.imageFiles.size} ảnh + tiếng lên Kaggle (${frames} khung, ước ${estimated} phút GPU)`);
    await createDataset(auth, {
      slug: datasetSlug,
      title: datasetSlug,
      files: [
        { name: "manifest.json", path: manifestFile },
        { name: "images.tar", path: tarFile },
        { name: "mix.m4a", path: req.audioFile },
        { name: "font.ttf", path: req.fontFile },
        { name: "subtitles.py", path: SUBTITLES_SCRIPT },
      ],
    });
    const timeoutMinutes = renderTimeoutMinutes(frames);
    const kernelUrl = await pushKernel(auth, { slug: kernelSlug, title: kernelSlug, datasetSlug, scriptPath: KERNEL_SCRIPT, gpu: true, timeoutMinutes });
    const session: KaggleRenderSession = { kernelSlug, datasetSlug, kernelUrl, startedAt: Date.now(), timeoutMinutes, fingerprint, state: "pending", attempts };
    await writeSession(req.dir, session);
    return session;
  } catch (e) {
    await deleteDataset(auth, datasetSlug);
    throw new RenderKaggleError(`đẩy kernel lỗi: ${errorText(e)}`);
  } finally {
    const { rm } = await import("node:fs/promises");
    await Promise.all([manifestFile, tarFile].map((f) => rm(f, { force: true })));
  }
}

/** Dựng `req.out` trên Kaggle. Ném RenderKaggleError khi không có video đúng thời lượng (kernel vẫn có thể còn chạy — session giữ lại để lần sau tải tiếp). */
export async function renderOnKaggle(req: KaggleRenderRequest): Promise<KaggleRenderOutcome> {
  const auth = kaggleAuth();
  if (!auth) throw new RenderKaggleError("thiếu KAGGLE_API_TOKEN / KAGGLE_USERNAME");
  const fingerprint = await fingerprintOf(req);
  const previous = await readSession(req.dir);
  const same = previous?.fingerprint === fingerprint ? previous : null;
  if (same?.state === "failed" && same.attempts >= MAX_ATTEMPTS) throw new RenderKaggleError(`Kaggle đã dựng lỗi ${same.attempts} lần cho video này`);
  const reuse = same && same.state !== "failed" && same.state !== "expired" ? same : null;
  if (reuse) req.log?.(`Dùng lại kernel Kaggle đã đẩy ${reuse.kernelUrl} (không đẩy mới)`);
  // Hàng chờ GPU quá hạn ("expired") không tính là một lượt dựng LỖI — giữ nguyên `attempts` để không đốt
  // lượt thử (MAX_ATTEMPTS) cho một tình trạng hạ tầng ngoài tầm kiểm soát của video này.
  const attempts = same?.state === "expired" ? same.attempts : (same?.attempts ?? 0) + 1;
  const session = reuse ?? (await pushSession({ auth, req, fingerprint, attempts }));
  const waitDeadline = Math.min(Date.now() + maxWaitMinutes() * MS_PER_MINUTE, session.startedAt + (session.timeoutMinutes + WAIT_SLACK_MINUTES) * MS_PER_MINUTE);
  const waited = await waitKernel(auth, session.kernelSlug, { deadline: waitDeadline, pollMs: WAIT_POLL_MS, onPhase: (phase) => req.log?.(`Kaggle: ${phase}`) });
  if (waited.phase === "timeout") throw new RenderKaggleError(`Kaggle chưa xong sau ${maxWaitMinutes()} phút chờ (kernel ${session.kernelUrl} vẫn có thể chạy tiếp)`);
  if (waited.phase === "queue-timeout") {
    await writeSession(req.dir, { ...session, state: "expired" });
    await deleteDataset(auth, session.datasetSlug);
    throw new RenderKaggleError(queueTimeoutNotice(waited.queueMinutes ?? 0, "dựng tại chỗ (ffmpeg) hoặc xếp hàng"));
  }
  const gpuSeconds = Math.round((Date.now() - session.startedAt) / MS_PER_SECOND);
  await recordGpuUsage(gpuSeconds, undefined, "render");
  if (waited.phase === "failed") {
    await writeSession(req.dir, { ...session, state: "failed" });
    await deleteDataset(auth, session.datasetSlug);
    throw new RenderKaggleError(`kernel Kaggle lỗi${waited.message ? `: ${waited.message.slice(0, 150)}` : ""} (${session.kernelUrl})`);
  }
  return finishDownload({ auth, session, req, gpuSeconds });
}

type FinishDownloadRequest = { auth: KaggleAuth; session: KaggleRenderSession; req: KaggleRenderRequest; gpuSeconds: number };

async function finishDownload(o: FinishDownloadRequest): Promise<KaggleRenderOutcome> {
  const { auth, session, req, gpuSeconds } = o;
  const out = await kernelOutput(auth, session.kernelSlug);
  const remote = out.files.find((f) => path.basename(f.fileName) === "video.mp4");
  if (!remote) throw new RenderKaggleError(`kernel xong nhưng không có video.mp4 (${session.kernelUrl})`);
  req.log?.("Tải video từ Kaggle");
  await downloadTo(remote.url, req.out);
  const length = await duration(req.out);
  const drift = length - req.seconds;
  if (Math.abs(drift) > MAX_DURATION_DRIFT_SECONDS) {
    const { rm } = await import("node:fs/promises");
    await rm(req.out, { force: true });
    throw new RenderKaggleError(`video Kaggle lệch thời lượng ${drift.toFixed(2)}s (> ${MAX_DURATION_DRIFT_SECONDS}s)`);
  }
  await writeSession(req.dir, { ...session, state: "done" });
  await deleteDataset(auth, session.datasetSlug);
  return { gpuSeconds, kernelUrl: session.kernelUrl, megabytes: (await stat(req.out)).size / BYTES_PER_MEGABYTE, drift };
}
