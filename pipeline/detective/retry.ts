import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const FIRST_ATTEMPT = "1";
const SECOND_ATTEMPT = "2";
const WORKFLOW = "detective.yml";
const DEFAULT_BRANCH = "main";

/** Tên các bước không đáng chạy lại: kịch bản quá ngắn thì chạy lại vẫn ngắn, và chính bước báo hỏng. */
export const FINAL_STEP = { voiceCheck: "Kiểm giọng", failure: "Báo hỏng" } as const;

const FINAL_STEPS: readonly string[] = Object.values(FINAL_STEP);

/** Dữ kiện xét chạy lại. */
export interface RetryRequest {
  /** Lượt thứ mấy, lấy từ workflow; thiếu thì không chạy lại. */
  attempt: string | undefined;
  /** Bước hỏng. */
  step: string;
  /** Lượt bị người bấm huỷ. */
  isCancelled: boolean;
}

/**
 * Lượt đầu hỏng vì máy, mạng hoặc AI thì được tự chạy lại đúng một lần.
 * @param request - lượt hiện tại, bước hỏng và việc huỷ
 * @returns true nếu nên gọi lượt hai thay vì báo hỏng
 */
export function canRetry({ attempt, step, isCancelled }: RetryRequest): boolean {
  return attempt === FIRST_ATTEMPT && !isCancelled && !FINAL_STEPS.includes(step);
}

/**
 * Gọi lượt hai cho cùng video; phần đã xong trên release được dùng lại.
 * @param videoId - mã video hoặc `thu-<tên>`
 */
export async function startSecondAttempt(videoId: string): Promise<void> {
  const branch = process.env.GITHUB_REF_NAME ?? DEFAULT_BRANCH;
  const inputs = ["-f", `video_id=${videoId}`, "-f", `lan=${SECOND_ATTEMPT}`];
  await run("gh", ["workflow", "run", WORKFLOW, "--ref", branch, ...inputs]);
}
