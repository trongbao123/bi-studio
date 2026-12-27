import { execFile, spawn } from "node:child_process";
import { rename, rm, stat } from "node:fs/promises";
import { constants as osConstants, setPriority } from "node:os";
import { promisify } from "node:util";
import { parseIntegratedLufs } from "./still";

const run = promisify(execFile);
/** Trần dữ liệu ffmpeg trả về qua stdout/stderr. */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE ?? "ffprobe";

/** Đuôi stderr giữ lại để báo lỗi của ffmpeg chạy kiểu stream. */
const STDERR_TAIL = 1500;

/** Đầu ghi vào stdin của một tiến trình ffmpeg đang chạy. */
export type FfmpegStdin = { write: (chunk: Uint8Array) => Promise<void>; finish: () => Promise<void>; abort: () => void };

/**
 * Chạy ffmpeg nhận dữ liệu qua stdin (`args` phải có `-i -`). `write` chờ khi ống đầy nên không phình RAM;
 * `finish` đóng stdin rồi chờ ffmpeg thoát (ném lỗi kèm đuôi stderr nếu mã thoát khác 0); `abort` giết tiến trình.
 */
export function ffmpegStdin(args: string[]): FfmpegStdin {
  const child = spawn(FFMPEG, ["-hide_banner", "-v", "error", "-y", ...args], { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d).slice(-STDERR_TAIL)));
  const closed = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg lỗi (${code}): ${stderr}`))));
  });
  closed.catch(() => {});
  child.stdin.on("error", () => {});
  return {
    write: (chunk) => new Promise<void>((resolve, reject) => child.stdin.write(chunk, (e) => (e ? reject(e) : resolve()))),
    finish: () => (child.stdin.end(), closed),
    abort: () => child.kill("SIGKILL"),
  };
}

export async function ffmpeg(args: string[]) {
  try {
    await run(FFMPEG, ["-hide_banner", "-v", "error", "-y", ...args], { maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    throw new Error(`ffmpeg lỗi: ${(err.stderr || err.message).slice(-1500)}`);
  }
}

/** Một lượt ffmpeg phụ phải huỷ được. */
export interface AbortableFfmpeg {
  /** Đối số sau các cờ chung. */
  args: string[];
  /** Huỷ thì tiến trình bị giết ngay. */
  signal: AbortSignal;
  /** Hạ ưu tiên CPU để không tranh với lượt ghép chính. */
  lowPriority?: boolean;
}

/**
 * Chạy ffmpeg giết được giữa chừng.
 *
 * @param job - Đối số, tín hiệu huỷ và mức ưu tiên.
 */
export async function ffmpegAbortable({ args, signal, lowPriority }: AbortableFfmpeg): Promise<void> {
  const running = run(FFMPEG, ["-hide_banner", "-v", "error", "-y", ...args], { maxBuffer: MAX_OUTPUT_BYTES, signal, killSignal: "SIGKILL" });
  const { pid } = running.child;
  if (lowPriority && pid) {
    lowerPriority(pid);
  }
  await running;
}

function lowerPriority(pid: number): void {
  try {
    setPriority(pid, osConstants.priority.PRIORITY_BELOW_NORMAL);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`⚠ Không hạ được ưu tiên ffmpeg: ${reason}`);
  }
}

/** Chạy ffmpeg và trả về dữ liệu nhị phân ở stdout (`-f rawvideo -`) — để đọc điểm ảnh, không ghi file. */
export async function ffmpegBytes(args: string[]): Promise<Buffer> {
  try {
    const { stdout } = await run(FFMPEG, ["-hide_banner", "-v", "error", ...args], { maxBuffer: MAX_OUTPUT_BYTES, encoding: "buffer" });
    return stdout;
  } catch (e) {
    const err = e as { stderr?: Buffer | string; message: string };
    throw new Error(`ffmpeg lỗi: ${String(err.stderr || err.message).slice(-1500)}`);
  }
}

/** Một lượt giải mã trả cả mẫu khung hình thô ở stdout lẫn thời điểm lỗi của các bộ lọc ở stderr. */
export async function scanVideoFrames(args: string[]): Promise<{ frames: Buffer; log: string }> {
  try {
    const { stdout, stderr } = await run(FFMPEG, ["-hide_banner", "-nostats", ...args], { maxBuffer: MAX_OUTPUT_BYTES, encoding: "buffer" });
    return { frames: stdout, log: stderr.toString() };
  } catch (error) {
    const failure = error as { stderr?: Buffer; message: string };
    throw new Error(`Lỗi giải mã bản xuất: ${(failure.stderr?.toString() || failure.message).slice(-1500)}`);
  }
}

/**
 * Chạy ffmpeg chỉ để ĐỌC log (signalstats, ssim… — xuất ra `-f null`): trả stdout + stderr.
 * Mặc định giữ log khi lệnh lỗi. QC bản xuất yêu cầu giải mã thành công trước khi dùng kết quả.
 */
export async function ffmpegLog(args: string[], options: { requireSuccess?: boolean } = {}): Promise<string> {
  try {
    const { stdout, stderr } = await run(FFMPEG, ["-hide_banner", "-nostats", ...args], { maxBuffer: 64 * 1024 * 1024 });
    return `${stdout}\n${stderr}`;
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    if (options.requireSuccess) throw new Error(`Không kiểm tra được toàn bộ media: ${(err.stderr || err.message).slice(-1500)}`);
    return `${err.stdout ?? ""}\n${err.stderr ?? err.message}`;
  }
}

export async function duration(file: string): Promise<number> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(stdout.trim());
}

/** Độ to tích hợp (LUFS) của file âm thanh, đo bằng ebur128 (~1 giây cho 40 phút); không đo được thì null. */
export async function measureLufs(file: string): Promise<number | null> {
  try {
    const { stderr } = await run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], { maxBuffer: 16 * 1024 * 1024 });
    return parseIntegratedLufs(stderr);
  } catch {
    return null;
  }
}

/** Chữ ký codec/kích thước/fps của các luồng — 2 file cùng chữ ký thì ghép concat `-c copy` an toàn. */
export async function streamSignature(file: string): Promise<string> {
  const { stdout } = await run(FFPROBE, [
    "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,sample_rate,channels", "-of", "json", file,
  ]);
  const streams = (JSON.parse(stdout).streams ?? []) as Record<string, unknown>[];
  return JSON.stringify(streams.map((s) => [s.codec_type, s.codec_name, s.width, s.height, s.pix_fmt, s.r_frame_rate, s.sample_rate, s.channels]));
}

/** Escape đường dẫn cho filter ffmpeg (dấu `:` và `\`). */
export function filterPath(p: string) {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

/** Thoát chữ cho `drawtext`: nháy đơn đổi thành nháy cong (drawtext không thoát được nháy trong nháy). */
export function escText(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\u2019").replace(/%/g, "\\%");
}

/**
 * Bọc một việc async để nó chỉ chạy ĐÚNG MỘT LẦN, mọi lời gọi sau (kể cả song song) dùng lại kết quả đó.
 * Khác `inflight` của drawImage: giữ cả sau khi xong, nên việc nặng dùng chung cả video (vẽ sprite) không làm lại.
 */
export function memoizeAsync<R>(job: () => Promise<R>): () => Promise<R> {
  let started: Promise<R> | null = null;
  return () => (started ??= job());
}

/** Chạy tối đa `limit` việc song song. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/**
 * Tạo file đúng một lần: đã có bản hoàn chỉnh thì bỏ qua (job trước bị huỷ/hết giờ thì chạy tiếp, không dựng lại).
 * Ghi vào file tạm rồi mới đổi tên → file dở dang của job bị huỷ không bao giờ được dùng lại.
 */
export async function once(file: string, make: (tmp: string) => Promise<unknown>): Promise<boolean> {
  if (await stat(file).then((s) => s.size > 0, () => false)) return false;
  const tmp = file.replace(/(\.\w+)$/, ".part$1");
  await rm(tmp, { force: true });
  await make(tmp);
  await rename(tmp, file);
  return true;
}
