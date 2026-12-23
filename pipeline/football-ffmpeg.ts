import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const MAX_OUTPUT_BYTES = 67_108_864;
const ERROR_TAIL_CHARS = 1500;

/** Một lượt chạy ffmpeg dừng được. */
export interface FfmpegCall {
  /** Tham số ffmpeg, chưa gồm cờ chung. */
  args: string[];
  /** Huỷ thì tiến trình con bị giết. */
  signal?: AbortSignal;
}

/** Đầu ra của một lượt ffmpeg. */
export interface FfmpegOutput {
  /** Dữ liệu nhị phân ở stdout. */
  stdout: Buffer;
  /** Log ở stderr. */
  stderr: string;
}

function failureText(error: unknown): string {
  const failure = error as { stderr?: Buffer; message: string };
  const detail = failure.stderr?.toString() || failure.message;

  return detail.slice(-ERROR_TAIL_CHARS);
}

/**
 * Chạy ffmpeg; khi huỷ thì giết tiến trình và chỉ trả sau khi nó đã thoát hẳn.
 *
 * @throws lý do huỷ của `signal`, hoặc Error kèm đuôi log của ffmpeg
 */
export async function runFootballFfmpeg({ args, signal }: FfmpegCall): Promise<FfmpegOutput> {
  signal?.throwIfAborted();
  const command = ["-hide_banner", "-nostats", "-y", ...args];
  const options = { maxBuffer: MAX_OUTPUT_BYTES, encoding: "buffer" as const, signal, killSignal: "SIGKILL" as const };
  const running = run(FFMPEG, command, options);
  const exited = new Promise<void>((resolve) => running.child.once("close", () => resolve()));
  try {
    const { stdout, stderr } = await running;

    return { stdout, stderr: stderr.toString() };
  } catch (error) {
    await exited;
    signal?.throwIfAborted();
    const detail = failureText(error);
    throw new Error(`ffmpeg lỗi: ${detail}`, { cause: error });
  }
}
