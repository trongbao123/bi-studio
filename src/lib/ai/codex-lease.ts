import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { decrypt } from "@/lib/crypto";
import { CODEX_ACCOUNTS, type CodexAccount } from "@/lib/constants/codex-account.constant";
import { SECRETS_KEY } from "@/lib/secret-keys";
import { CodexAccountId } from "./enums/CodexAccountId.enum";

/** Khoá lease của acc Pro (giữ tên cũ cho code/test đang import). */
export const CODEX_LEASE_KEY = CODEX_ACCOUNTS[CodexAccountId.Pro].leaseKey;
/** Tài khoản mặc định của mọi hàm lease: acc Pro, như trước khi có acc Plus. */
const PRO_ACCOUNT = CODEX_ACCOUNTS[CodexAccountId.Pro];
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
export async function acquireCodexRefreshLease(holder: string, now = Date.now(), account: CodexAccount = PRO_ACCOUNT): Promise<boolean> {
  const lease: CodexLease = { holder, expiresAt: now + CODEX_LEASE_MS };
  const won = await db()
    .insert(appSettings)
    .values({ key: account.leaseKey, value: lease })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: lease, updatedAt: new Date() },
      setWhere: sql`(${appSettings.value}->>'expiresAt')::bigint <= ${now} OR ${appSettings.value}->>'holder' = ${holder}`,
    })
    .returning({ key: appSettings.key });
  return won.length > 0;
}

/** Nhả lease sớm cho job khác; chỉ xoá khi chính holder này còn giữ, tránh xoá nhầm lease của job đã giành lại sau khi hết hạn. */
export async function releaseCodexRefreshLease(holder: string, account: CodexAccount = PRO_ACCOUNT): Promise<void> {
  await db()
    .delete(appSettings)
    .where(and(eq(appSettings.key, account.leaseKey), sql`${appSettings.value}->>'holder' = ${holder}`));
}

export type CodexLeaseOutcome = "held" | "busy" | "unavailable";

/** Xin lease làm mới; lỗi DB (hoặc chạy local không có DB) không được làm chết lượt vẽ nên báo "unavailable" để người gọi rơi về gate trong tiến trình. */
export async function tryAcquireCodexLease(holder: string, account: CodexAccount = PRO_ACCOUNT): Promise<CodexLeaseOutcome> {
  try {
    const acquired = await acquireCodexRefreshLease(holder, Date.now(), account);
    const outcome: CodexLeaseOutcome = acquired ? "held" : "busy";

    return outcome;
  } catch (error) {
    console.warn(`⚠ Không xin được khoá làm mới token Codex (${error instanceof Error ? error.message : error}) — chỉ khoá trong tiến trình`);
    return "unavailable";
  }
}

/** Nhả lease mà không ném lỗi: nhả hỏng chỉ làm job khác chờ tới khi lease tự hết hạn, không đáng làm hỏng ảnh đã vẽ. */
export async function releaseCodexLeaseQuietly(holder: string, account: CodexAccount = PRO_ACCOUNT): Promise<void> {
  await releaseCodexRefreshLease(holder, account).catch((error) =>
    console.warn(`⚠ Không nhả được khoá làm mới token Codex (${error instanceof Error ? error.message : error}) — khoá tự hết hạn`),
  );
}

/**
 * Đọc thẳng token Codex đã lưu trong DB và ném lỗi khi DB hỏng — `loadSecrets` nuốt lỗi DB rồi giữ nguyên `process.env`,
 * nên "đọc lại" lúc DB chập chờn sẽ trả về token có thể đã bị job khác xoay. Chưa có token lưu trên web thì dùng
 * token từ môi trường (đọc DB vẫn thành công). Token đọc được cũng đưa vào `process.env` cho các lượt vẽ sau trong tiến trình.
 */
export async function readCodexAuthFromDb(account: CodexAccount = PRO_ACCOUNT): Promise<string | undefined> {
  const authEnv = account.env;
  try {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SECRETS_KEY));
    const encrypted = (row?.value as Record<string, string> | undefined)?.[authEnv];
    if (!encrypted) return process.env[authEnv];
    const auth = decrypt(encrypted);
    process.env[authEnv] = auth;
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
export async function readCodexLease(account: CodexAccount = PRO_ACCOUNT): Promise<CodexLease | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, account.leaseKey));
  return (row?.value as CodexLease | undefined) ?? null;
}

/** Gia hạn khoá định kỳ trong lúc lượt vẽ chạy; mất khoá chỉ cảnh báo vì giết lượt vẽ giữa chừng thì phí cả lượt Codex. Trả hàm dừng. */
function startCodexLeaseRenewal(holder: string, account: CodexAccount): () => void {
  const warnLost = (reason: unknown) => console.warn(`⚠ Không gia hạn được khoá làm mới token Codex (${reason}) — lượt vẽ vẫn chạy tiếp`);
  const timer = setInterval(() => {
    acquireCodexRefreshLease(holder, Date.now(), account)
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
  /** Huỷ thì thôi chờ ngay ở nhịp poll kế tiếp. */
  signal?: AbortSignal;
};
export type FreshOrFreeWait = { outcome: "fresh"; auth: string; waitedMs: number } | { outcome: "free" | "timeout"; waitedMs: number };

/** Chờ tới khi token trong DB đã mới (dùng luôn) hoặc khoá trống (holder chết, đi giành lại); quá `maxWaitMs` thì báo timeout. */
export async function waitForFreshAuthOrFreeLease(waitInput: WaitFreshOrFreeInput): Promise<FreshOrFreeWait> {
  const { readAuth, readLease, needsRefresh, sleep, pollMs, maxWaitMs, signal } = waitInput;
  let waitedMs = 0;
  while (waitedMs < maxWaitMs) {
    signal?.throwIfAborted();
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
  /** Huỷ thì bỏ chờ lease (không gọi `fn`); lượt đã giữ lease và đang chạy `fn` không bị cắt. */
  signal?: AbortSignal;
  /** Tài khoản có token đang làm mới; bỏ trống = acc Pro. */
  account?: CodexAccount;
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
  const { holder, fn, currentAuth, readAuth, needsRefresh, account = PRO_ACCOUNT } = input;
  const storedAuth = await readAuth().catch(async (error) => {
    await releaseCodexLeaseQuietly(holder, account);
    throw error;
  });
  if (!needsRefresh(storedAuth)) {
    await releaseCodexLeaseQuietly(holder, account);
    return fn(storedAuth!);
  }
  const stopRenewal = startCodexLeaseRenewal(holder, account);
  try {
    return await fn(storedAuth ?? currentAuth()!);
  } finally {
    stopRenewal();
    await releaseCodexLeaseQuietly(holder, account);
  }
}

/**
 * Chạy `fn` khi token Codex cần làm mới mà không để hai job cùng làm mới một refresh token. Job giữ khoá làm mới;
 * job khác chờ tới khi token mới xuất hiện hoặc khoá trống, quá `CODEX_REFRESH_WAIT_MAX_MS` thì ném lỗi — KHÔNG gọi `fn`
 * bằng token cũ vì `codexImage` sẽ tự làm mới song song. DB lỗi thì không có khoá nào để tôn trọng nên chạy như cũ.
 */
export async function runCodexRefreshUnderLease<T>(input: RunUnderLeaseInput<T>): Promise<T> {
  const { holder, fn, currentAuth, readAuth, readLease, needsRefresh, sleep, pollMs = DEFAULT_POLL_MS, account = PRO_ACCOUNT, signal } = input;
  let waitedMs = 0;
  while (waitedMs < CODEX_REFRESH_WAIT_MAX_MS) {
    signal?.throwIfAborted();

    const outcome = await tryAcquireCodexLease(holder, account);
    if (outcome === "unavailable") return fn(currentAuth()!);
    if (outcome === "held") return runHoldingLease(input);

    const wait = await waitForFreshAuthOrFreeLease({ readAuth, readLease, needsRefresh, sleep, pollMs, maxWaitMs: CODEX_REFRESH_WAIT_MAX_MS - waitedMs, signal });
    if (wait.outcome === "fresh") return fn(wait.auth);
    if (wait.outcome === "free") await sleep(pollMs);

    waitedMs += wait.waitedMs + (wait.outcome === "free" ? pollMs : 0);
  }
  throw new Error("Token Codex đang được job khác làm mới quá lâu — bỏ lượt vẽ này");
}

/** Số phút sau `last_refresh` mà token Codex được coi là sắp hết hạn. */
const CODEX_REFRESH_AFTER_MINUTES = 40;

/** Token Codex quá tuổi này thì lượt kế tiếp sẽ làm mới (xoay refresh token) ở đầu lượt chạy. */
const CODEX_REFRESH_AFTER_MS = CODEX_REFRESH_AFTER_MINUTES * MS_PER_MINUTE;

/** Token đã quá `CODEX_REFRESH_AFTER_MS` kể từ `last_refresh`; thiếu mốc hoặc JSON hỏng cũng tính là cần làm mới. */
export function codexNeedsRefresh(authJson: string | undefined, now = Date.now()): boolean {
  try {
    const at = Date.parse(JSON.parse(authJson ?? "{}").last_refresh ?? "");
    return !Number.isFinite(at) || now - at > CODEX_REFRESH_AFTER_MS;
  } catch {
    return true;
  }
}

/** Cổng trong tiến trình theo env của tài khoản: một tài khoản làm mới tuần tự, các tài khoản không chặn nhau. */
const accountGates = new Map<string, Promise<unknown>>();

/** Lỗi do chính việc người gọi chạy dưới token (vd schema JSON bị từ chối), không phải lỗi làm mới token. */
const callerFailures = new WeakSet<object>();

/** Đánh dấu lỗi của `fn` để cổng không báo nhầm là lượt làm mới token lỗi. */
function markCallerFailures<T>(fn: (auth: string) => Promise<T>): (auth: string) => Promise<T> {
  return async (auth) => {
    try {
      return await fn(auth);
    } catch (error) {
      if (typeof error === "object" && error !== null) {
        callerFailures.add(error);
      }
      throw error;
    }
  };
}

/** Lỗi này đến từ `fn` của người gọi, không phải từ bước làm mới token. */
function isCallerFailure(error: unknown): boolean {
  return typeof error === "object" && error !== null && callerFailures.has(error);
}

/** Lượt làm mới trước lỗi thì chính người gọi lượt đó đã nhận lỗi; lượt sau vẫn phải chạy tiếp nên chỉ ghi log (không có token). */
function logPreviousRefreshFailure(error: unknown): void {
  if (isCallerFailure(error)) {
    return;
  }

  console.warn(`ℹ Lượt làm mới token Codex trước đó lỗi (${error instanceof Error ? error.message : error}) — lượt này vẫn chạy`);
}

/** Chờ lượt làm mới đang xếp hàng trước của tài khoản (nếu có) xong, dù xong thành công hay lỗi. */
async function waitForPreviousRefresh(accountEnv: string): Promise<void> {
  const previous = accountGates.get(accountEnv) ?? Promise.resolve();
  await previous.catch(logPreviousRefreshFailure);
}

/** Chờ `ms` mili giây (poll lease). */
const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Làm mới token của `account` dưới lease (job khác chờ rồi dùng token mới trong DB). */
function runAccountRefresh<T>(account: CodexAccount, fn: (auth: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const current = () => process.env[account.env];
  if (!codexNeedsRefresh(current())) return fn(current()!);

  const refreshed = runCodexRefreshUnderLease({
    holder: codexLeaseHolder(),
    account,
    signal,
    fn,
    currentAuth: current,
    readAuth: () => readCodexAuthFromDb(account),
    readLease: () => readCodexLease(account),
    needsRefresh: codexNeedsRefresh,
    sleep: sleepMs,
  });

  return refreshed;
}

/**
 * Chạy `fn` với token của `account`. Token còn mới thì chạy song song bình thường; sắp hết hạn thì chỉ MỘT lượt trong
 * tiến trình được làm mới (các lượt khác chờ rồi dùng token mới), và giữa các job GitHub thì qua lease riêng của tài khoản.
 * Đường vẽ ảnh và đường việc chữ của cùng một tài khoản phải đi qua hàm này để không cùng xoay một refresh token.
 */
export async function withCodexAccountAuth<T>(account: CodexAccount, fn: (auth: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
  await waitForPreviousRefresh(account.env);
  if (!codexNeedsRefresh(process.env[account.env])) return fn(process.env[account.env]!);

  const run = waitForPreviousRefresh(account.env).then(() => runAccountRefresh(account, markCallerFailures(fn), signal));
  accountGates.set(account.env, run);

  return run;
}
