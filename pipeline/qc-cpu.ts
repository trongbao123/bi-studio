import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { RunQcInput } from "./qc-kaggle";
import { cuesInWindow, qcChunkTemplate, verdictsFromResults, windowId } from "./qc-kaggle-output";
import { QcPromptKey } from "@/lib/prompts/enums/QcPromptKey.enum";
import type { WindowReviews } from "./crew/qc-kaggle-review";
import { recordLocalJob } from "@/lib/ai/job-usage";

const DEFAULT_FRAME_STEP_SECONDS = 30;
const DEFAULT_BUDGET_MINUTES = 45;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const TIMEOUT_EXIT = 124;
const TIMEOUT_KILL_EXIT = 137;

export const CPU_FAILURE_REASON = "CPU QC không chạy được";
export const CPU_BUDGET_REASON = "Hết ngân sách QC CPU";

function positiveInteger(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

/** Cùng một ngân sách cho các vòng sửa của bản dựng, chỉ tính thời gian thực thi CPU. */
export function cpuReviewSettings(env: Record<string, string | undefined> = process.env) {
  return {
    frameStep: positiveInteger(env.QC_CPU_FRAME_EVERY_SECONDS, DEFAULT_FRAME_STEP_SECONDS),
    remainingMs: positiveInteger(env.QC_CPU_BUDGET_MINUTES, DEFAULT_BUDGET_MINUTES) * MS_PER_MINUTE,
  };
}

function runCpuWorker(args: string[]): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const worker = spawn("timeout", args, { stdio: "inherit" });
    worker.once("error", reject);
    worker.once("close", resolve);
  });
}

/** GNU timeout giới hạn cả nhóm tiến trình cài model, FFmpeg, Whisper và llama.cpp. */
export function reviewWindowsOnCpu(batch: RunQcInput, settings: ReturnType<typeof cpuReviewSettings>): Promise<WindowReviews> {
  return recordLocalJob({ job: "video-qc", model: "qwen3-vl-2b-cpu" }, () => runCpuReview(batch, settings));
}

async function runCpuReview(batch: RunQcInput, settings: ReturnType<typeof cpuReviewSettings>): Promise<WindowReviews> {
  const started = performance.now();
  const dir = await mkdtemp(path.join(tmpdir(), "qc-cpu-"));
  const manifest = path.join(dir, "jobs.json");
  const checkpoint = path.join(dir, "results.json");
  const jobs = batch.windows.map((window, index) => ({
    ...window, id: windowId(index), file: path.resolve(batch.file), context: batch.context, cues: cuesInWindow(batch.cues, window),
  }));
  let reason = CPU_FAILURE_REASON;
  let results: unknown = { windows: [] };
  try {
    const prompts = { [QcPromptKey.Chunk]: qcChunkTemplate() };
    await writeFile(manifest, JSON.stringify({ frameStep: settings.frameStep, prompts, windows: jobs }));
    const seconds = (settings.remainingMs - (performance.now() - started)) / MS_PER_SECOND;
    if (seconds <= 0) {
      reason = CPU_BUDGET_REASON;
    } else {
      const code = await runCpuWorker(["--kill-after=5s", `${seconds}s`, "bash", "scripts/qc-cpu.sh", manifest, checkpoint]);
      const killedAfterDeadline = code === TIMEOUT_KILL_EXIT && performance.now() - started >= settings.remainingMs;
      if (code === TIMEOUT_EXIT || killedAfterDeadline) reason = CPU_BUDGET_REASON;
      const data = await readFile(checkpoint, "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      });
      if (data) results = JSON.parse(data);
    }
    const verdicts = verdictsFromResults(results, new Map(jobs.map(job => [job.id, job])));
    return {
      engine: "cpu", reviewedWindows: batch.windows,
      verdicts: jobs.map(job => verdicts.get(job.id) ?? "skipped"),
      failures: batch.windows.flatMap((window, index) => verdicts.has(jobs[index].id) ? [] : [{ ...window, reason }]),
    };
  } finally {
    settings.remainingMs = Math.max(0, settings.remainingMs - (performance.now() - started));
    await rm(dir, { force: true, recursive: true });
  }
}
