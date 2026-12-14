// QC AI trên Kaggle (QC_ENGINE=kaggle): gom các cửa sổ mẫu của MỘT video thành MỘT kernel GPU (Qwen3-VL xem khung hình + Whisper nghe tiếng)
// → results.json theo schema QcWindowVerdict. Không dùng Gemini. Lỗi/quá hạn chờ GPU → QcKaggleError; runner tiếp tục chấm các cửa sổ còn thiếu bằng CPU.
// Kernel không chứa secret; dataset private, xoá sau khi xong.
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { QcWindow } from "@/lib/ai/gemini-video";
import { KAGGLE_FAILURE_REASONS } from "./crew/qc-infra-failure";
import { gpuMinutes } from "./i2v-plan";
import { createDataset, deleteDataset, downloadTo, gpuQuota, kaggleAuth, KERNEL_TIMEOUT_MINUTES, kernelOutput, pushKernel, recordGpuUsage, waitKernel, type KaggleAuth } from "./kaggle";
import { buildJobsJson, cuesInWindow, verdictsFromResults, windowId, type QcJobWindow } from "./qc-kaggle-output";
import { makeVlmProxy } from "./qc-proxy";
import { quotaAllows } from "./tts-kaggle";
import type { QcWindowVerdict } from "@/lib/crew/qc-types";
import type { Cue } from "./text";

export type QcEngine = "kaggle" | "cpu" | "default";

/** `QC_ENGINE` (biến repo): kaggle | cpu | (mặc định) không đặt. Giá trị lạ → mặc định. */
export function qcEngine(env: Record<string, string | undefined> = process.env): QcEngine {
  const engine = env.QC_ENGINE?.trim().toLowerCase();
  return engine === "kaggle" || engine === "cpu" ? engine : "default";
}

export type QcKaggleFailure = keyof typeof KAGGLE_FAILURE_REASONS;

/** Kaggle không chấm được (hạ tầng): `kind` quyết định lý do hiển thị, xem `KAGGLE_FAILURE_REASONS`. */
export class QcKaggleError extends Error {
  constructor(readonly kind: QcKaggleFailure, detail = "") {
    super(`${KAGGLE_FAILURE_REASONS[kind]}${detail ? ` (${detail})` : ""}`);
  }
}

const SCRIPT_DIR = path.join(process.cwd(), "kaggle/qcvlm");
const RESULTS_FILE = "results.json";
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;
const BYTES_PER_MB = 1_048_576;
/** Nạp model + cài gói ~ phút kernel cố định, và phút GPU cho mỗi cửa sổ 10 phút (đo ở spike — xem báo cáo QC-KAGGLE-VLM). */
const SETUP_MINUTES = 12;
const MINUTES_PER_WINDOW = 8;
const WAIT_SLACK_MINUTES = 10;

/** Ước phút GPU cho `windowCount` cửa sổ (~10 phút video mỗi cửa sổ). */
export function estimateQcMinutes(windowCount: number): number {
  return SETUP_MINUTES + MINUTES_PER_WINDOW * windowCount;
}

/** Một lượt chấm: file video đang QC, các cửa sổ mẫu, ngữ cảnh kênh và cue lời kể theo giây của `file`. */
export type RunQcInput = { file: string; windows: QcWindow[]; context: string; cues: Cue[] };

async function prepareWindows(job: RunQcInput, dir: string): Promise<{ jobs: QcJobWindow[]; files: { name: string; path: string }[] }> {
  const jobs: QcJobWindow[] = [];
  const files: { name: string; path: string }[] = [];
  for (const [index, window] of job.windows.entries()) {
    const id = windowId(index);
    const proxy = path.join(dir, `${id}.mp4`);
    await makeVlmProxy(job.file, proxy, window);
    jobs.push({ ...window, id, file: `${id}.mp4`, context: job.context, cues: cuesInWindow(job.cues, window) });
    files.push({ name: `${id}.mp4`, path: proxy });
  }
  return { jobs, files };
}

type KernelRun = { auth: KaggleAuth; stamp: string; minutes: number };

async function runKernel(o: KernelRun): Promise<{ results: unknown; gpuSeconds: number }> {
  const kernelSlug = `mts-qcvlm-run-${o.stamp}`;
  const datasetSlug = `mts-qcvlm-data-${o.stamp}`;
  const startedAt = Date.now();
  const timeoutMinutes = Math.max(KERNEL_TIMEOUT_MINUTES, o.minutes * 2);
  await pushKernel(o.auth, { slug: kernelSlug, title: kernelSlug, datasetSlug, scriptPath: path.join(SCRIPT_DIR, "run.py"), timeoutMinutes });
  const waited = await waitKernel(o.auth, kernelSlug, { deadline: startedAt + (timeoutMinutes + WAIT_SLACK_MINUTES) * MS_PER_MINUTE });
  if (waited.phase === "queue-timeout") throw new QcKaggleError("queueTimeout", `${waited.queueMinutes} phút`);
  if (waited.phase === "timeout") throw new QcKaggleError("runTimeout");
  const gpuSeconds = Math.round((Date.now() - startedAt) / MS_PER_SECOND);
  const kernelRun = await kernelOutput(o.auth, kernelSlug).catch(() => ({ files: [], log: "" }));
  for (const line of kernelRun.log.split("\n")) if (line.startsWith("MTS_QC") || line.startsWith("MTS_")) console.log(`  ${line.slice(0, 400)}`);
  if (waited.phase === "failed") throw new QcKaggleError("kernelFailed", waited.message.slice(0, 120));
  const remote = kernelRun.files.find((file) => file.fileName === RESULTS_FILE);
  if (!remote) throw new QcKaggleError("kernelFailed", "kernel không ghi results.json");
  const local = path.join(tmpdir(), `${kernelSlug}-${RESULTS_FILE}`);
  await downloadTo(remote.url, local);
  try {
    return { results: JSON.parse(await readFile(local, "utf8")), gpuSeconds };
  } finally {
    await rm(local, { force: true });
  }
}

/**
 * Chấm MỌI cửa sổ của một video bằng MỘT kernel Kaggle. Trả verdict theo từng cửa sổ (thiếu = kernel không trả/ hỏng cửa sổ đó).
 * Ném `QcKaggleError` khi không có kết quả nào dùng được (chưa cấu hình, hết quota GPU, hết hạn chờ, kernel lỗi/quá hạn).
 */
export async function reviewWindowsOnKaggle(job: RunQcInput): Promise<Map<QcWindow, QcWindowVerdict>> {
  const auth = kaggleAuth();
  if (!auth) throw new QcKaggleError("notConfigured");
  const minutes = estimateQcMinutes(job.windows.length);
  if (!quotaAllows(await gpuQuota().catch(() => null), minutes)) throw new QcKaggleError("gpuQuota", `cần ~${minutes} phút`);
  const dir = await mkdtemp(path.join(tmpdir(), "qcvlm-"));
  const stamp = Date.now().toString(36);
  const datasetSlug = `mts-qcvlm-data-${stamp}`;
  try {
    const { jobs, files } = await prepareWindows(job, dir);
    const jobsFile = path.join(dir, "jobs.json");
    await writeFile(jobsFile, buildJobsJson(jobs));
    const scoring = path.join(dir, "qc_scoring.py");
    await copyFile(path.join(SCRIPT_DIR, "qc_scoring.py"), scoring);
    const bytes = (await Promise.all(files.map((file) => stat(file.path)))).reduce((sum, item) => sum + item.size, 0);
    console.log(`● QC Kaggle: ${job.windows.length} cửa sổ, proxy ${(bytes / BYTES_PER_MB).toFixed(1)} MB, ước ~${minutes} phút GPU`);
    try {
      await createDataset(auth, { slug: datasetSlug, title: datasetSlug, files: [{ name: "jobs.json", path: jobsFile }, { name: "qc_scoring.py", path: scoring }, ...files] });
      const { results, gpuSeconds } = await runKernel({ auth, stamp, minutes });
      await recordGpuUsage(gpuSeconds, undefined, "video-qc");
      console.log(`  QC Kaggle: xong sau ${gpuMinutes(gpuSeconds)} phút kernel`);
      const byId = verdictsFromResults(results, new Map(jobs.map((job) => [job.id, { from: job.from, to: job.to }])));
      return new Map(jobs.flatMap((sent, index) => (byId.has(sent.id) ? [[job.windows[index], byId.get(sent.id)!] as const] : [])));
    } catch (error) {
      if (error instanceof QcKaggleError) throw error;
      throw new QcKaggleError("kernelFailed");
    }
  } finally {
    await deleteDataset(auth, datasetSlug).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
}

