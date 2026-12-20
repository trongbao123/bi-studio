import { spawn } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { escapeHtml, notify } from "@/lib/notify";

/** Dự phòng sau Kaggle: ngắn vì daily còn việc khác. Engine `cpu` là nguồn nhạc duy nhất nên được ~1 giờ cho setup (pip + tải ~8 GB) và vài bài 90 giây. */
const DEFAULT_BUDGET_MINUTES = { auto: 30, cpu: 60 };
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;
/** Mã thoát của GNU `timeout` khi chính nó dừng lệnh: 124 hết ngân sách, 137 SIGKILL sau `--kill-after`. 137 cũng là mã của OOM-kill, nên chỉ coi là hết giờ khi thời gian chạy đã đủ ngân sách. */
const BUDGET_EXPIRED_EXIT_CODES: readonly number[] = [124, 137];
/** Số ký tự cuối của stderr giữ lại để báo lỗi: đủ chứa dòng `ERROR:` của pip mà không đẩy cả log cài đặt vào tin nhắn. */
const STDERR_TAIL_CHARS = 1500;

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

/** Kết thúc tiến trình sinh nhạc. */
type WorkerOutcome = {
  /** Mã thoát; null khi tiến trình bị tín hiệu giết. */
  exitCode: number | null;
  /** Thời gian chạy thực tế, để phân biệt hết giờ thật với bị giết sớm. */
  elapsedMs: number;
  /** Những ký tự cuối của stderr, dùng làm bằng chứng khi báo lỗi. */
  stderrTail: string;
};

/**
 * Lỗi thật của lượt sinh nhạc CPU (cài pip hỏng, script văng); hết ngân sách của `timeout` không tính.
 * @param outcome - Kết quả tiến trình đã kết thúc.
 * @param budgetMs - Ngân sách thời gian đã giao cho `timeout`.
 * @returns `true` khi mã thoát khác 0 và không phải hết giờ thật (mã 124/137 chỉ tính khi đã chạy đủ ngân sách).
 */
function isWorkerFailure(outcome: WorkerOutcome, budgetMs: number): boolean {
  const { exitCode, elapsedMs } = outcome;
  if (exitCode === null) return false;
  if (exitCode === 0) return false;

  const budgetReached = elapsedMs >= budgetMs;
  const timeoutCode = BUDGET_EXPIRED_EXIT_CODES.includes(exitCode);

  return !(timeoutCode && budgetReached);
}

/**
 * Ghi lỗi ra stderr của job và báo chủ kênh đúng một lần; gửi tin hỏng chỉ cảnh báo, không làm hỏng lượt daily.
 * @param detail - Mã thoát hoặc thông điệp lỗi kèm đuôi stderr.
 */
async function reportMusicCpuFailure(detail: string): Promise<void> {
  console.error(`❌ Nhạc CPU: cài đặt/sinh nhạc lỗi — ${detail}`);
  try {
    await notify(`❌ Nhạc AI (CPU) lỗi, thư viện nhạc không có bài mới:\n<pre>${escapeHtml(detail)}</pre>`);
  } catch (error) {
    const reason = errorText(error);
    console.warn(`⚠ Nhạc CPU: không báo được lỗi cho chủ kênh: ${reason}`);
  }
}

/**
 * Chuyển giá trị bắt được trong `catch` thành chuỗi đọc được.
 * @param error - Giá trị bị ném.
 * @returns Thông điệp của `Error`, hoặc chuỗi hoá của giá trị khác.
 */
function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;

  return String(error);
}

/**
 * Chạy script sinh nhạc; stdout giữ nguyên ra log job, stderr vừa chuyển tiếp vừa giữ đuôi để báo lỗi.
 * @param args - Đối số của GNU `timeout`.
 * @returns Mã thoát và đuôi stderr khi tiến trình đóng; từ chối khi không khởi động được.
 */
function spawnMusicWorker(args: readonly string[]): Promise<WorkerOutcome> {
  return new Promise<WorkerOutcome>((resolve, reject) => {
    const worker = spawn("timeout", [...args], { stdio: ["inherit", "inherit", "pipe"] });
    const startedAt = Date.now();
    let stderrTail = "";
    worker.stderr?.on("data", (chunk: Buffer) => {
      process.stderr.write(chunk);
      stderrTail = `${stderrTail}${chunk.toString("utf8")}`.slice(-STDERR_TAIL_CHARS);
    });
    worker.once("error", reject);
    worker.once("close", (exitCode: number | null) => resolve({ exitCode, elapsedMs: Date.now() - startedAt, stderrTail }));
  });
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
  const workerArgs = ["--kill-after=5s", `${budgetSeconds}s`, "bash", "scripts/music-cpu.sh", manifest, outputDir];
  let outcome: WorkerOutcome | null = null;
  try {
    outcome = await spawnMusicWorker(workerArgs);
    if (isWorkerFailure(outcome, budgetMs)) await reportMusicCpuFailure(`mã thoát ${outcome.exitCode}\n${outcome.stderrTail.trim()}`);
  } catch (error) {
    await reportMusicCpuFailure(errorText(error));
  }
  for (const job of jobs) {
    const file = path.join(outputDir, `music-${job.key}.wav`);
    if (await stat(file).then(entry => entry.isFile() && entry.size > 0, () => false)) wavs.set(job.key, file);
  }
  if (outcome?.exitCode === 0 && wavs.size === 0) {
    await reportMusicCpuFailure(`worker thoát 0 nhưng không ra bài nào (lỗi sinh bị script nuốt)\n${outcome.stderrTail.trim()}`);
  }

  return wavs;
}
