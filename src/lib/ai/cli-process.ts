import { spawn, type ChildProcess } from "node:child_process";
import type { Command } from "./cli";

/** Force a deadline-bound CLI and its descendants to relinquish their pipes. */
const CLI_TERMINATION_SIGNAL = "SIGKILL";

/** Hard limit for one text generation subprocess. */
const TIMEOUT_MS = 1_200_000;

/** Kết quả một lần chạy lệnh CLI. */
export interface CliRunResult {
  /** Exit status or null when killed by a signal. */
  code: number | null;
  /** Provider output parsed after the child closes. */
  stdout: string;
  /** Provider diagnostics used to classify failures. */
  stderr: string;
  /** Signal that ended the child, null when it exited by itself. */
  signal: NodeJS.Signals | null;
  /** Wall-clock run time in milliseconds. */
  elapsedMs: number;
  /** True when the hard deadline killed the child. */
  timedOut: boolean;
}

/** Stop descendants that inherit CLI pipes along with their deadline-bound launcher. */
function terminateCli(child: ChildProcess, isolateProcessGroup: boolean, reject: (reason: unknown) => void): void {
  if (!isolateProcessGroup || !child.pid) {
    child.kill(CLI_TERMINATION_SIGNAL);
    return;
  }

  try {
    process.kill(-child.pid, CLI_TERMINATION_SIGNAL);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
      reject(error);
    }
  }
}

/** Release both deadline listeners when the process closes or fails to spawn. */
function bindCliDeadline(child: ChildProcess, isolateProcessGroup: boolean, reject: (reason: unknown) => void, deadline: { timedOut: boolean }, signal?: AbortSignal) {
  const stop = () => terminateCli(child, isolateProcessGroup, reject);
  const timer = setTimeout(() => {
    deadline.timedOut = true;
    stop();
  }, TIMEOUT_MS);

  signal?.addEventListener("abort", stop, { once: true });

  const clearDeadline = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  };

  child.once("error", clearDeadline);
  child.once("close", clearDeadline);
}

/** Wait for the CLI streams to close before its temporary workspace is released. */
export function runTextCli(cmd: Command, cwd: string, signal?: AbortSignal): Promise<CliRunResult> {
  signal?.throwIfAborted();

  return new Promise((resolve, reject) => {
    const isolateProcessGroup = signal !== undefined && process.platform !== "win32";
    const child = spawn(cmd.bin, cmd.args, { cwd, detached: isolateProcessGroup, env: cmd.env as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const startedAt = Date.now();
    const deadline = { timedOut: false };

    bindCliDeadline(child, isolateProcessGroup, reject, deadline, signal);

    child.stdout.on("data", (d: Buffer) => (stdout += d));
    child.stderr.on("data", (d: Buffer) => (stderr += d));
    child.once("error", reject);
    child.on("close", (code, killedBy) => {
      if (signal?.aborted) {
        reject(signal.reason);
      } else {
        resolve({ code, stdout, stderr, signal: killedBy, elapsedMs: Date.now() - startedAt, timedOut: deadline.timedOut });
      }
    });
    child.stdin.on("error", (error) => {
      if (!signal?.aborted) {
        reject(error);
      }
    });
    child.stdin.end(cmd.stdin);
  });
}
