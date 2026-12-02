// Cổng làm mới token Grok dùng CHUNG cho mọi lượt gọi Grok (vẽ ảnh `pipeline/images.ts`, chat
// `pipeline/crew/research-job.ts`): nhiều lượt cùng làm mới một refresh token thì xAI có thể thu hồi token cũ
// (giống Codex) — chỉ cho 1 lượt làm mới chạy tại một thời điểm, lượt sau đọc `GROK_AUTH_JSON` đã được lưu lại.
import { saveSecret } from "@/lib/secrets";
import { grokNeedsRefresh, parseGrokAuth } from "./grok";

let grokGate: Promise<unknown> = Promise.resolve();

/**
 * Gọi `fn` với `GROK_AUTH_JSON` hiện tại: token còn hạn thì gọi ngay (nhiều lượt song song được); sắp hết hạn
 * thì xếp sau lượt làm mới đang chạy (nếu có), tránh 2 lượt cùng refresh. `fn` (`grokImage`/`grokChat`) vẫn tự
 * kiểm/làm mới token khi cần — cổng này chỉ chặn ĐUA nhau làm mới, không thay cho việc đó.
 */
export async function withGrokAuth<T>(fn: (authJson: string) => Promise<T>): Promise<T> {
  await grokGate.catch(() => {});
  const fresh = (() => {
    try {
      return !grokNeedsRefresh(parseGrokAuth(process.env.GROK_AUTH_JSON ?? ""));
    } catch {
      return false;
    }
  })();
  if (fresh) return fn(process.env.GROK_AUTH_JSON!);
  const run = grokGate.catch(() => {}).then(() => fn(process.env.GROK_AUTH_JSON!));
  grokGate = run;
  return run;
}

/** Token Grok vừa làm mới — lưu lại `GROK_AUTH_JSON` (DB mã hoá, qua `saveSecret`) + biến môi trường tiến trình, để lượt sau dùng ngay, không làm mới lại. */
export async function saveGrokAuthRefresh(fresh: string): Promise<void> {
  process.env.GROK_AUTH_JSON = fresh;
  await saveSecret("GROK_AUTH_JSON", fresh).catch((e: unknown) => console.warn("⚠ Không lưu được token Grok mới:", e instanceof Error ? e.message : e));
}
