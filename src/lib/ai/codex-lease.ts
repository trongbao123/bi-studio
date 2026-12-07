import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { SECRETS_KEY } from "@/lib/secret-keys";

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

const CODEX_AUTH_ENV = "CODEX_AUTH_JSON";

/**
 * Đọc thẳng token Codex đã lưu trong DB và ném lỗi khi DB hỏng — `loadSecrets` nuốt lỗi DB rồi giữ nguyên `process.env`,
 * nên "đọc lại" lúc DB chập chờn sẽ trả về token có thể đã bị job khác xoay. Chưa có token lưu trên web thì dùng
 * token từ môi trường (đọc DB vẫn thành công). Token đọc được cũng đưa vào `process.env` cho các lượt vẽ sau trong tiến trình.
 */
export async function readCodexAuthFromDb(): Promise<string | undefined> {
  try {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SECRETS_KEY));
    const encrypted = (row?.value as Record<string, string> | undefined)?.[CODEX_AUTH_ENV];
    if (!encrypted) return process.env[CODEX_AUTH_ENV];
    const auth = decrypt(encrypted);
    process.env[CODEX_AUTH_ENV] = auth;
    return auth;
  } catch (error) {
    throw new Error(`Không đọc được token Codex từ DB (${error instanceof Error ? error.message : error}) — bỏ lượt vẽ này`);
  }
}

/**
 * Chạy lượt vẽ chậm nhất đã thấy mất 22 phút (CLI Codex làm mới token ở đầu lượt, token mới chỉ được lưu sau khi vẽ xong),
 * nên job chờ phải kiên nhẫn dài hơn thế mới không bỏ lượt oan.
 */
const MS_PER_MINUTE = 60_000;
const REFRESH_WAIT_MAX_MINUTES = 25;
export const CODEX_REFRESH_WAIT_MAX_MS = REFRESH_WAIT_MAX_MINUTES * MS_PER_MINUTE;
/** Gia hạn khoá mỗi nửa hạn lease: lỡ một nhịp (DB chậm) vẫn còn nửa hạn để nhịp sau kịp. */
export const CODEX_LEASE_RENEW_MS = CODEX_LEASE_MS / 2;

/** Đọc lease hiện tại để job đang chờ biết holder còn sống (lease còn hạn) hay đã chết (hết hạn vì ngừng gia hạn). */
export async function readCodexLease(): Promise<CodexLease | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CODEX_LEASE_KEY));
  return (row?.value as CodexLease | undefined) ?? null;
}

/** Gia hạn khoá định kỳ trong lúc lượt vẽ chạy; mất khoá chỉ cảnh báo vì giết lượt vẽ giữa chừng thì phí cả lượt Codex. Trả hàm dừng. */
function startCodexLeaseRenewal(holder: string): () => void {
  const warnLost = (reason: unknown) => console.warn(`⚠ Không gia hạn được khoá làm mới token Codex (${reason}) — lượt vẽ vẫn chạy tiếp`);
  const timer = setInterval(() => {
    acquireCodexRefreshLease(holder)
      .then((renewed) => renewed || warnLost("khoá đã bị job khác giữ"))
      .catch((error) => warnLost(error instanceof Error ? error.message : error));
  }, CODEX_LEASE_RENEW_MS);
  return () => clearInterval(timer);
}

export type WaitFreshOrFreeInput = {
  readAuth: () => Promise<string | undefined>;
  readLease: () => Promise<CodexLease | null>;
  needsRefresh: (auth: string | undefined) => boolean;
  sleep: (ms: number) => Promise<void>;
  pollMs: number;
  maxWaitMs: number;
};
export type FreshOrFreeWait = { outcome: "fresh"; auth: string; waitedMs: number } | { outcome: "free" | "timeout"; waitedMs: number };

/** Chờ tới khi token trong DB đã mới (dùng luôn) hoặc khoá trống (holder chết, đi giành lại); quá `maxWaitMs` thì báo timeout. */
export async function waitForFreshAuthOrFreeLease(waitInput: WaitFreshOrFreeInput): Promise<FreshOrFreeWait> {
  const { readAuth, readLease, needsRefresh, sleep, pollMs, maxWaitMs } = waitInput;
  let waitedMs = 0;
  while (waitedMs < maxWaitMs) {
    const auth = await readAuth();
    if (!needsRefresh(auth)) return { outcome: "fresh", auth: auth!, waitedMs };
    if (leaseIsFree(await readLease(), Date.now())) return { outcome: "free", waitedMs };
    await sleep(pollMs);
    waitedMs += pollMs;
  }
  return { outcome: "timeout", waitedMs };
}

export type RunUnderLeaseInput<T> = {
  holder: string;
  fn: (auth: string) => Promise<T>;
  currentAuth: () => string | undefined;
  readAuth: () => Promise<string | undefined>;
  readLease: () => Promise<CodexLease | null>;
  needsRefresh: (auth: string | undefined) => boolean;
  sleep: (ms: number) => Promise<void>;
  pollMs?: number;
};

/**
 * Đã giữ khoá: đọc lại token từ DB vì job trước có thể vừa làm mới xong và nhả khoá — refresh lại bằng token đã xoay là
 * cách OpenAI khoá phiên. Token đã mới thì nhả khoá và dùng luôn; chưa thì để `fn` làm mới trong lúc khoá được gia hạn,
 * nhả sau khi `fn` xong (khi đó token mới đã được lưu).
 */
async function runHoldingLease<T>(input: RunUnderLeaseInput<T>): Promise<T> {
  const { holder, fn, currentAuth, readAuth, needsRefresh } = input;
  const storedAuth = await readAuth().catch(async (error) => {
    await releaseCodexLeaseQuietly(holder);
    throw error;
  });
  if (!needsRefresh(storedAuth)) {
    await releaseCodexLeaseQuietly(holder);
    return fn(storedAuth!);
  }
  const stopRenewal = startCodexLeaseRenewal(holder);
  try {
    return await fn(storedAuth ?? currentAuth()!);
  } finally {
    stopRenewal();
    await releaseCodexLeaseQuietly(holder);
  }
}

/**
 * Chạy `fn` khi token Codex cần làm mới mà không để hai job cùng làm mới một refresh token. Job giữ khoá làm mới;
 * job khác chờ tới khi token mới xuất hiện hoặc khoá trống, quá `CODEX_REFRESH_WAIT_MAX_MS` thì ném lỗi — KHÔNG gọi `fn`
 * bằng token cũ vì `codexImage` sẽ tự làm mới song song. DB lỗi thì không có khoá nào để tôn trọng nên chạy như cũ.
 */
export async function runCodexRefreshUnderLease<T>(input: RunUnderLeaseInput<T>): Promise<T> {
  const { holder, fn, currentAuth, readAuth, readLease, needsRefresh, sleep, pollMs = DEFAULT_POLL_MS } = input;
  let waitedMs = 0;
  while (waitedMs < CODEX_REFRESH_WAIT_MAX_MS) {
    const outcome = await tryAcquireCodexLease(holder);
    if (outcome === "unavailable") return fn(currentAuth()!);
    if (outcome === "held") return runHoldingLease(input);
    const wait = await waitForFreshAuthOrFreeLease({ readAuth, readLease, needsRefresh, sleep, pollMs, maxWaitMs: CODEX_REFRESH_WAIT_MAX_MS - waitedMs });
    if (wait.outcome === "fresh") return fn(wait.auth);
    if (wait.outcome === "free") await sleep(pollMs);
    waitedMs += wait.waitedMs + (wait.outcome === "free" ? pollMs : 0);
  }
  throw new Error("Token Codex đang được job khác làm mới quá lâu — bỏ lượt vẽ này");
}
