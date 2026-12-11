import { spawn } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const DEFAULT_BUDGET_MINUTES = 30;
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;

export type MusicJob = { key: string; channel: string; mood: string; prompt: string; seconds: number };
export type MusicCpuRequest = { dir: string; jobs: readonly MusicJob[] };

/** Zero disables CPU generation; invalid settings retain the bounded default. */
export function musicCpuBudgetMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.MUSIC_CPU_BUDGET_MINUTES;
  if (!raw?.trim()) return DEFAULT_BUDGET_MINUTES * MS_PER_MINUTE;
  const minutes = Number(raw);
  if (!Number.isSafeInteger(minutes) || minutes < 0) return DEFAULT_BUDGET_MINUTES * MS_PER_MINUTE;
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
  await writeFile(manifest, JSON.stringify({ budget_seconds: budgetMs / MS_PER_SECOND, items: jobs }));
  try {
    await new Promise<void>((resolve, reject) => {
      const worker = spawn("timeout", ["--kill-after=5s", `${budgetMs / MS_PER_SECOND}s`, "bash", "scripts/music-cpu.sh", manifest, outputDir], { stdio: "inherit" });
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
