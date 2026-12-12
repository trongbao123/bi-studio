import { spawn } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** Dự phòng sau Kaggle: ngắn vì daily còn việc khác. Engine `cpu` là nguồn nhạc duy nhất nên được ~1 giờ cho setup (pip + tải ~8 GB) và vài bài 90 giây. */
const DEFAULT_BUDGET_MINUTES = { auto: 30, cpu: 60 };
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;

export type MusicEngineSetting = "auto" | "cpu";
export type MusicJob = { key: string; channel: string; mood: string; prompt: string; seconds: number };
export type MusicCpuRequest = { dir: string; jobs: readonly MusicJob[] };

/** `MUSIC_ENGINE=cpu` bỏ qua Kaggle hẳn (GPU tắc); mọi giá trị khác giữ luồng cũ Kaggle → CPU. */
export function musicEngine(env: Record<string, string | undefined> = process.env): MusicEngineSetting {
  return env.MUSIC_ENGINE?.trim().toLowerCase() === "cpu" ? "cpu" : "auto";
}

/** Zero disables CPU generation; invalid settings retain the bounded default of the engine. */
export function musicCpuBudgetMs(env: Record<string, string | undefined> = process.env): number {
  const defaultMs = DEFAULT_BUDGET_MINUTES[musicEngine(env)] * MS_PER_MINUTE;
  const raw = env.MUSIC_CPU_BUDGET_MINUTES;
  if (!raw?.trim()) return defaultMs;
  const minutes = Number(raw);
  if (!Number.isSafeInteger(minutes) || minutes < 0) return defaultMs;
  return minutes * MS_PER_MINUTE;
}

/** GNU timeout bounds the whole process group, including lazy pip/model downloads. Partial completed WAVs survive. */
export async function runMusicOnCpu({ dir, jobs }: MusicCpuRequest): Promise<Map<string, string>> {
  const wavs = new Map<string, string>();
  const budgetMs = musicCpuBudgetMs();
  if (!budgetMs || !jobs.length) return wavs;
  const outputDir = path.join(dir, "cpu-output");
  await mkdir(outputDir, { recursive: true });
  const manifest = path.join(dir, "cpu-jobs.json");
  const budgetSeconds = budgetMs / MS_PER_SECOND;
  const deadlineEpoch = Math.floor(Date.now() / MS_PER_SECOND) + budgetSeconds;
  await writeFile(manifest, JSON.stringify({ budget_seconds: budgetSeconds, deadline_epoch: deadlineEpoch, items: jobs }));
  try {
    await new Promise<void>((resolve, reject) => {
      const worker = spawn("timeout", ["--kill-after=5s", `${budgetSeconds}s`, "bash", "scripts/music-cpu.sh", manifest, outputDir], { stdio: "inherit" });
      worker.once("error", reject);
      worker.once("close", () => resolve());
    });
  } catch (error) {
    console.warn(`⚠ Nhạc CPU: ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const job of jobs) {
    const file = path.join(outputDir, `music-${job.key}.wav`);
    if (await stat(file).then(entry => entry.isFile() && entry.size > 0, () => false)) wavs.set(job.key, file);
  }
  return wavs;
}
