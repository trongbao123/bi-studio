import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";

export const CODEX_LEASE_KEY = "codex_refresh_lease";
/** Đủ cho một lượt làm mới token (vài giây) cộng dư; job giữ lease rồi chết thì sau chừng này job khác tự giành lại. */
export const CODEX_LEASE_MS = 120_000;
const DEFAULT_POLL_MS = 5_000;

export type CodexLease = { holder: string; expiresAt: number };

/** Lease trống khi chưa ai giữ hoặc đã quá hạn — hạn đúng bằng `now` cũng tính là hết. */
export function leaseIsFree(lease: CodexLease | null, now: number): boolean {
  if (!lease) return true;
  return lease.expiresAt <= now;
}

/** Định danh job đang chạy: các job GitHub khác nhau có `GITHUB_RUN_ID` khác nhau, chạy tay thì rơi về tên máy. */
export function codexLeaseHolder(): string {
  return process.env.GITHUB_RUN_ID ?? process.env.HOSTNAME ?? "local";
}

/**
 * Giành quyền làm mới token Codex bằng MỘT câu lệnh upsert có điều kiện: đọc-rồi-ghi hai bước sẽ để hai job
 * cùng thấy "trống" và cùng làm mới. Cùng holder xin lại thì được (gia hạn).
 */
export async function acquireCodexRefreshLease(holder: string, now = Date.now()): Promise<boolean> {
  const lease: CodexLease = { holder, expiresAt: now + CODEX_LEASE_MS };
  const won = await db()
    .insert(appSettings)
    .values({ key: CODEX_LEASE_KEY, value: lease })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: lease, updatedAt: new Date() },
      setWhere: sql`(${appSettings.value}->>'expiresAt')::bigint <= ${now} OR ${appSettings.value}->>'holder' = ${holder}`,
    })
    .returning({ key: appSettings.key });
  return won.length > 0;
}

/** Nhả lease sớm cho job khác; chỉ xoá khi chính holder này còn giữ, tránh xoá nhầm lease của job đã giành lại sau khi hết hạn. */
export async function releaseCodexRefreshLease(holder: string): Promise<void> {
  await db()
    .delete(appSettings)
    .where(and(eq(appSettings.key, CODEX_LEASE_KEY), sql`${appSettings.value}->>'holder' = ${holder}`));
}

export type WaitForOtherRefreshInput = {
  readAuth: () => Promise<string | undefined>;
  needsRefresh: (auth: string | undefined) => boolean;
  sleep: (ms: number) => Promise<void>;
  pollMs?: number;
};

/**
 * Chờ job khác làm mới xong token. Hết hạn lease mà token vẫn cũ thì trả bản đọc mới nhất cho người gọi tự quyết,
 * không ném lỗi và không tự làm mới song song (chính điều này từng làm OpenAI khoá refresh token).
 */
export async function waitForOtherCodexRefresh(refreshWait: WaitForOtherRefreshInput): Promise<string | undefined> {
  const { readAuth, needsRefresh, sleep, pollMs = DEFAULT_POLL_MS } = refreshWait;
  let waitedMs = 0;
  let auth = await readAuth();
  while (needsRefresh(auth) && waitedMs < CODEX_LEASE_MS) {
    await sleep(pollMs);
    waitedMs += pollMs;
    auth = await readAuth();
  }
  return auth;
}

export type CodexLeaseOutcome = "held" | "busy" | "unavailable";

/** Xin lease làm mới; lỗi DB (hoặc chạy local không có DB) không được làm chết lượt vẽ nên báo "unavailable" để người gọi rơi về gate trong tiến trình. */
export async function tryAcquireCodexLease(holder: string): Promise<CodexLeaseOutcome> {
  try {
    return (await acquireCodexRefreshLease(holder)) ? "held" : "busy";
  } catch (error) {
    console.warn(`⚠ Không xin được khoá làm mới token Codex (${error instanceof Error ? error.message : error}) — chỉ khoá trong tiến trình`);
    return "unavailable";
  }
}

/** Nhả lease mà không ném lỗi: nhả hỏng chỉ làm job khác chờ tới khi lease tự hết hạn, không đáng làm hỏng ảnh đã vẽ. */
export async function releaseCodexLeaseQuietly(holder: string): Promise<void> {
  await releaseCodexRefreshLease(holder).catch((error) =>
    console.warn(`⚠ Không nhả được khoá làm mới token Codex (${error instanceof Error ? error.message : error}) — khoá tự hết hạn`),
  );
}

/** Nạp lại secret từ DB rồi đọc token Codex mà job khác vừa lưu. */
export async function readCodexAuthFromDb(): Promise<string | undefined> {
  await loadSecrets(true);
  return process.env.CODEX_AUTH_JSON;
}

/** Số lần xin lease tối đa: lần đầu, rồi một lần nữa sau khi chờ hết hạn lease của job kia. */
export const CODEX_LEASE_ATTEMPTS = 2;

export type RunUnderLeaseInput<T> = {
  holder: string;
  fn: (auth: string) => Promise<T>;
  currentAuth: () => string | undefined;
  readAuth: () => Promise<string | undefined>;
  needsRefresh: (auth: string | undefined) => boolean;
  sleep: (ms: number) => Promise<void>;
};

/**
 * Chạy `fn` khi token Codex cần làm mới: chỉ job giữ lease được để `fn` tự làm mới. Job không giành được thì chờ rồi dùng
 * token mới; chờ xong token vẫn cũ thì xin lại lease, hết lượt xin thì ném lỗi — gọi `fn` bằng token cũ sẽ tự làm mới
 * song song với job kia, đúng cuộc đua từng làm OpenAI khoá phiên. DB lỗi thì không có lease nào để tôn trọng nên chạy như cũ.
 */
export async function runCodexRefreshUnderLease<T>(input: RunUnderLeaseInput<T>): Promise<T> {
  const { holder, fn, currentAuth, readAuth, needsRefresh, sleep } = input;
  for (let attempt = 1; attempt <= CODEX_LEASE_ATTEMPTS; attempt++) {
    const outcome = await tryAcquireCodexLease(holder);
    if (outcome === "unavailable") return fn(currentAuth()!);
    if (outcome === "held") {
      try {
        return await fn(currentAuth()!);
      } finally {
        await releaseCodexLeaseQuietly(holder);
      }
    }
    const waited = await waitForOtherCodexRefresh({ readAuth, needsRefresh, sleep });
    if (!needsRefresh(waited)) return fn(waited!);
  }
  throw new Error("Token Codex đang được job khác làm mới quá lâu — bỏ lượt vẽ này");
}
