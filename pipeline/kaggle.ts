// Điều phối Kaggle (REST API v1, token KGAT_… kiểu Bearer): upload dataset ảnh → push kernel GPU → poll → tải clip về.
// Lỗi / timeout / không có GPU thì KHÔNG ném: trả `clips` rỗng + lý do để render dùng ảnh tĩnh như thường.
// clean-scan-allow: file-length — design brief KAGGLE-QUEUE-TIMEOUT §4 chọn tập trung hạn hàng chờ GPU + cầu dao
// MỘT chỗ ở đây (waitKernel/finishI2v/pushKernel) để mọi bên gọi dùng chung, thay vì lặp lại ở 5+ file caller.
import { channelRenderLimit } from "./render-limits";
import { waitForStudioAi } from "@/lib/ai/studio-pause";
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { buildCallLogRow } from "@/lib/ai/call-log";
import { buildUsageDelta, LOCAL_PROVIDER, recordJobUsage } from "@/lib/ai/job-usage";
import type { AiJobId } from "@/lib/ai/jobs";
import { WEB_URL } from "@/lib/notify";
import { KAGGLE_GPU_USAGE_MODEL } from "@/lib/limits";
export { fetchKaggleGpuQuota as gpuQuota } from "@/lib/kaggle-quota";
import { buildManifest, datasetFiles, gpuMinutes, kaggleSlug, kernelFailureKind, kernelPhase, kernelPushBody, manifestJobs, parseClipLog, type ClipJob, type ClipResult, type KernelPhase } from "./i2v-plan";
import type { ModelProbe as ModelSpec } from "./i2v-sweep";
import { progressLine, type I2vProgressState } from "./i2v-progress";

const API = "https://www.kaggle.com/api/v1";
/** Tối đa chờ kernel (đẩy → xong), theo yêu cầu ≈ 60 phút. */
export const KERNEL_TIMEOUT_MINUTES = 60;
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const POLL_MS = 20_000;
const API_TIMEOUT_MS = 60_000;
const PROGRESS_TIMEOUT_MS = 10_000;
const DISPOSABLE_SLUG_NONCE_BYTES = 8;
const CLEANUP_TIMEOUT_MS = 8_000;
const KERNEL_DELETE_URL = "https://api.kaggle.com/v1/kernels.KernelsApiService/DeleteKernel";
const DATASET_READY_TIMEOUT_MS = 5 * 60_000;
const SCRIPT_PATH = path.join(process.cwd(), "kaggle/i2v/run.py");
const BYTES_PER_MB = 1_048_576;
/** PUT blob: tối thiểu 2 phút, cộng thêm 1 phút cho mỗi 20 MB (đường lên chậm nhất đã gặp ~0,35 MB/giây). */
const PUT_BASE_TIMEOUT_MS = 120_000;
const PUT_MS_PER_MB = 3_000;
/** Tải stream: tối thiểu 3 phút, cộng 1 phút cho mỗi 40 MB (file output tới ~1,9 GB). */
const DOWNLOAD_BASE_TIMEOUT_MS = 180_000;
const DOWNLOAD_MS_PER_MB = 1_500;
/** Chưa biết cỡ file (danh sách output của Kaggle không kèm cỡ) → cho 30 phút. */
const DOWNLOAD_UNKNOWN_SIZE_TIMEOUT_MS = 30 * MS_PER_MINUTE;
/** Vướng giới hạn kernel đồng thời: thử lại 3 lần, cách nhau 2 phút, rồi mới báo lỗi. */
const LIMIT_RETRY = { tries: 3, waitMs: 2 * MS_PER_MINUTE } as const;
/** Hàng chờ (phase "queued") quá hạn riêng này thì coi Kaggle chưa cấp GPU — lùi ngay, không chờ hạn tổng của kernel. */
const DEFAULT_QUEUE_TIMEOUT_MINUTES = 15;

export type KaggleAuth = { username: string; token: string };

/** Token lấy từ env, KHÔNG bao giờ ghi vào log; thiếu thì null (bỏ qua clip động). */
export function kaggleAuth(env: NodeJS.ProcessEnv = process.env): KaggleAuth | null {
  const token = env.KAGGLE_API_TOKEN?.trim();
  const username = env.KAGGLE_USERNAME?.trim();
  return token && username ? { username, token } : null;
}

async function api<T>(auth: KaggleAuth, route: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}/${route}`, {
    ...init,
    headers: { Authorization: `Bearer ${auth.token}`, ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...init.headers },
    signal: init.signal ?? AbortSignal.timeout(API_TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Kaggle ${route.split("?")[0]} ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Hạn chờ PUT blob theo cỡ file (ms). */
export const putTimeoutMs = (bytes: number) => PUT_BASE_TIMEOUT_MS + Math.ceil(bytes / BYTES_PER_MB) * PUT_MS_PER_MB;

/** Hạn chờ tải stream theo cỡ file (ms); chưa biết cỡ thì dùng mức tối thiểu. */
export const downloadTimeoutMs = (bytes: number) => DOWNLOAD_BASE_TIMEOUT_MS + Math.ceil(bytes / BYTES_PER_MB) * DOWNLOAD_MS_PER_MB;

/** Upload 1 file thành blob, trả token để gắn vào dataset. */
async function uploadBlob(auth: KaggleAuth, file: string, name: string): Promise<string> {
  const bytes = await readFile(file);
  const start = await api<{ token: string; createUrl: string }>(auth, "blobs/upload", {
    method: "POST",
    body: JSON.stringify({ type: "dataset", name, contentLength: bytes.length, lastModifiedEpochSeconds: Math.floor((await stat(file)).mtimeMs / 1000) }),
  });
  const put = await fetch(start.createUrl, { method: "PUT", body: bytes, signal: AbortSignal.timeout(putTimeoutMs(bytes.length)) });
  if (!put.ok) throw new Error(`Upload blob ${name} lỗi ${put.status}`);
  return start.token;
}

/** Tạo dataset riêng tư từ các file; trả khi dataset đã sẵn sàng để kernel gắn vào. */
export async function createDataset(auth: KaggleAuth, o: { slug: string; title: string; files: { name: string; path: string }[] }): Promise<void> {
  const files: { token: string }[] = [];
  for (const f of o.files) files.push({ token: await uploadBlob(auth, f.path, f.name) });
  const created = await api<{ error?: string }>(auth, "datasets/create/new", {
    method: "POST",
    body: JSON.stringify({ ownerSlug: auth.username, slug: o.slug, title: o.title, licenseName: "CC0-1.0", isPrivate: true, files }),
  });
  if (created.error) throw new Error(`Tạo dataset lỗi: ${created.error}`);
  const deadline = Date.now() + DATASET_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    // Trả chuỗi JSON thuần ("ready"); 403 ngắn ngay sau khi tạo là bình thường (dữ liệu chưa đồng bộ).
    const status = await api<string | { status?: string }>(auth, `datasets/status/${auth.username}/${o.slug}`).catch(() => "");
    if ((typeof status === "string" ? status : (status.status ?? "")).toLowerCase() === "ready") return;
    await sleep(5000);
  }
  throw new Error("Dataset Kaggle không sẵn sàng sau 5 phút");
}

/** Xoá dataset tạm (giữ tài khoản gọn); lỗi bỏ qua. */
export async function deleteDataset(auth: KaggleAuth, slug: string, signal?: AbortSignal): Promise<void> {
  await api(auth, `dataset/${auth.username}/${slug}/delete`, { method: "POST", body: "{}", signal }).catch(() => {});
}

/** Lỗi push do vướng giới hạn số kernel chạy đồng thời của tài khoản (HTTP 429 hoặc lời báo "concurrent/too many/maximum"). */
export const isKernelLimitError = (message: string) => /\b429\b|concurrent|too many|maximum.*(session|kernel)|(session|kernel).*limit/i.test(message);

type LimitRetry = { tries?: number; waitMs?: number; sleep?: (ms: number) => Promise<void> };

/** Chạy `attempt`; vướng giới hạn đồng thời thì chờ rồi thử lại tối đa `tries` lần, lỗi khác ném ngay. */
export async function retryOnKernelLimit<T>(attempt: () => Promise<T>, { tries = LIMIT_RETRY.tries, waitMs = LIMIT_RETRY.waitMs, sleep: wait = sleep }: LimitRetry = {}): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await attempt();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (n >= tries || !isKernelLimitError(message)) throw e;
      console.log(`  Kaggle đang chạy đủ số kernel cho phép — chờ ${waitMs / MS_PER_MINUTE} phút rồi thử lại (${n}/${tries - 1})`);
      await wait(waitMs);
    }
  }
}

/** `KAGGLE_QUEUE_TIMEOUT_MINUTES` (biến repo, mặc định 15) — hàng chờ "queued" quá hạn này thì coi Kaggle chưa cấp GPU. */
export function queueTimeoutMinutes(env: NodeJS.ProcessEnv = process.env): number {
  const minutes = Number(env.KAGGLE_QUEUE_TIMEOUT_MINUTES);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_QUEUE_TIMEOUT_MINUTES;
}

/** Đã ở "queued" liên tục quá `limitMs` (tính từ `queuedSince` tới `now`) chưa — hàm thuần, test bằng đồng hồ giả. */
export function queueExpired(queuedSince: number, now: number, limitMs: number): boolean {
  return now - queuedSince >= limitMs;
}

/** Câu log/Telegram chuẩn khi hàng chờ GPU quá hạn (AC-4) — bên gọi điền tên đường dự phòng đã dùng. */
export function queueTimeoutNotice(minutes: number, fallback: string): string {
  return `Kaggle chưa cấp GPU sau ${minutes} phút — lùi về ${fallback}`;
}

/** Cầu dao nghỉ bao lâu rồi mới cho thử GPU lại (`KAGGLE_BREAKER_COOLDOWN_MINUTES`, mặc định 30): một lần hàng chờ quá hạn ở bước
 * đầu job (đọc giọng) không được chặn bước ghép video chạy sau vài giờ, nhưng cũng không thử dồn mỗi 5 phút khi Kaggle đang tắc. */
const DEFAULT_BREAKER_COOLDOWN_MINUTES = 30;
const MS_PER_MINUTE_BREAKER = 60_000;

export function breakerCooldownMs(env: NodeJS.ProcessEnv = process.env): number {
  const minutes = Number(env.KAGGLE_BREAKER_COOLDOWN_MINUTES);
  return (Number.isFinite(minutes) && minutes >= 0 ? minutes : DEFAULT_BREAKER_COOLDOWN_MINUTES) * MS_PER_MINUTE_BREAKER;
}


/** Cầu dao theo PROCESS: hàng chờ GPU quá hạn thì `pushKernel` chặn kernel GPU mới cho tới khi hết thời gian nghỉ (AC-3). */
let gpuQueueTrippedAt: number | null = null;

/** Cầu dao còn đóng (đang chặn) tại `now` không — hàm thuần, test bằng đồng hồ giả. */
export function breakerOpen(trippedAt: number | null, now: number, cooldownMs: number): boolean {
  return trippedAt !== null && now - trippedAt < cooldownMs;
}

function tripGpuQueueBreaker(minutes: number): void {
  if (breakerOpen(gpuQueueTrippedAt, Date.now(), breakerCooldownMs())) return;
  gpuQueueTrippedAt = Date.now();
  console.warn(`⚠ ${queueTimeoutNotice(minutes, "dự phòng")} — tạm tắt Kaggle GPU ${breakerCooldownMs() / MS_PER_MINUTE_BREAKER} phút`);
}

/** Cầu dao GPU (AC-3) không chặn — caller kiểm TRƯỚC khi upload dataset, tránh tốn công upload rồi mới bị `pushKernel` chặn. */
export function gpuQueueAvailable(): boolean {
  return !breakerOpen(gpuQueueTrippedAt, Date.now(), breakerCooldownMs());
}

export type PushKernelOptions = { slug: string; title: string; datasetSlug: string; scriptPath?: string; gpu?: boolean; timeoutMinutes?: number; retry?: LimitRetry };

/** Push script lên Kaggle làm kernel riêng tư (GPU theo `gpu`, mặc định bật); vướng giới hạn đồng thời thì thử lại. Trả URL kernel. */
export async function pushKernel(auth: KaggleAuth, o: PushKernelOptions): Promise<string> {
  if ((o.gpu ?? true) && !gpuQueueAvailable()) throw new Error("Kaggle GPU đang tạm tắt (hàng chờ GPU quá hạn gần đây) — dùng đường dự phòng");
  await reapOrphanKernels(auth);
  const script = await readFile(o.scriptPath ?? SCRIPT_PATH, "utf8");
  const body = kernelPushBody({ username: auth.username, slug: o.slug, title: o.title, script, datasetSlug: o.datasetSlug, timeoutSeconds: (o.timeoutMinutes ?? KERNEL_TIMEOUT_MINUTES) * SECONDS_PER_MINUTE, gpu: o.gpu });
  await retryOnKernelLimit(async () => {
    await waitForStudioAi();
    const res = await api<{ error?: string; ref?: string; invalidDatasetSources?: string[] }>(auth, "kernels/push", { method: "POST", body: JSON.stringify(body) });
    if (res.error || res.invalidDatasetSources?.length) throw new Error(`Push kernel lỗi: ${res.error ?? `dataset không hợp lệ ${res.invalidDatasetSources}`}`);
  }, (o.gpu ?? true) && channelRenderLimit() > 1 ? { ...o.retry, tries: 1 } : o.retry);
  return `https://www.kaggle.com/code/${auth.username}/${o.slug}`;
}

/** Read the kernel phase and optional failure message. */
export async function kernelState(auth: KaggleAuth, slug: string, signal?: AbortSignal): Promise<{ phase: KernelPhase; message: string; cancelled: boolean }> {
  const s = await api<{ status: string; failureMessage?: string }>(auth, `kernels/status?userName=${auth.username}&kernelSlug=${slug}`, { signal });
  return { phase: kernelPhase(s.status), message: s.failureMessage || s.status, cancelled: /cancel/i.test(s.status) };
}

type KernelPoll = ({ ok: true } & Awaited<ReturnType<typeof kernelState>>) | { ok: false };

/**
 * `kernelState`, không ném: lỗi mạng/API thoáng qua (5xx/429/timeout) trả `{ ok: false }` — KHÔNG đoán phase,
 * để caller giữ trạng thái cũ (không đẩy đồng hồ hàng chờ, không coi lỗi poll là "queued").
 */
async function pollKernel(auth: KaggleAuth, slug: string, signal?: AbortSignal): Promise<KernelPoll> {
  return kernelState(auth, slug, signal).then((r) => ({ ok: true as const, ...r }), () => ({ ok: false as const }));
}

type KernelOutput = { files: { fileName: string; url: string }[]; log: string };

/** Log (nối các dòng stdout/stderr) + danh sách file output của kernel. */
export async function kernelOutput(auth: KaggleAuth, slug: string, signal?: AbortSignal): Promise<KernelOutput> {
  const o = await api<{ files?: { fileName: string; url: string }[]; logNullable?: string; log?: string }>(auth, `kernels/output?userName=${auth.username}&kernelSlug=${slug}`, { signal });
  const raw = o.logNullable ?? o.log ?? "[]";
  let log = raw;
  try {
    log = (JSON.parse(raw) as { data: string }[]).map((l) => l.data).join("");
  } catch {
    /* log dạng text thô */
  }
  return { files: o.files ?? [], log };
}

/** Tải `url` về `file` bằng stream (file output tới ~1,9 GB không được nạp vào RAM); ghi tạm rồi đổi tên nên không để lại file dở. */
export async function downloadTo(url: string, file: string, o: { bytes?: number } = {}): Promise<void> {
  const reply = await fetch(url, { signal: AbortSignal.timeout(o.bytes ? downloadTimeoutMs(o.bytes) : DOWNLOAD_UNKNOWN_SIZE_TIMEOUT_MS) });
  if (!reply.ok || !reply.body) throw new Error(`Tải output lỗi ${reply.status}`);
  const partial = `${file}.part`;
  try {
    await pipeline(Readable.fromWeb(reply.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(partial));
    await rename(partial, file);
  } catch (e) {
    await rm(partial, { force: true });
    throw e;
  }
}

export type WaitKernelResult = { phase: KernelPhase | "timeout" | "queue-timeout"; message: string; cancelled?: boolean; queueMinutes?: number };

/** Đồng hồ hàng chờ GPU dùng chung cho `waitKernel` + `finishI2v` — test tiêm `now`/`sleep` giả, khỏi chờ thật. */
export type QueueGuardClock = { queueTimeoutMinutes?: number; now?: () => number; sleep?: (ms: number) => Promise<void> };

export type WaitKernelOptions = {
  deadline: number;
  pollMs?: number;
  onPhase?: (phase: KernelPhase) => void;
  /** Kernel GPU chịu hạn hàng chờ riêng + cầu dao; kernel CPU (gpu:false) bỏ qua cả hai. Mặc định true. */
  gpu?: boolean;
} & QueueGuardClock;

type QueuedKernelCheck = { auth: KaggleAuth; slug: string; tracker: { since: number | null }; now: number; limitMs: number; canDelete?: boolean };

/**
 * Đang "queued" từ `tracker.since`; quá `limitMs` thì trip cầu dao + trả số phút đã chờ — chưa quá hạn thì null.
 * Xoá kernel (giải slot) chỉ khi `canDelete` (mặc định true) — phiên resumed từ file không được phép tự xoá kernel
 * (cùng ranh giới với nhánh hết hạn tổng ở `finishI2v`, xem `ownedDisposableKernels`).
 */
async function expireQueuedKernel(o: QueuedKernelCheck): Promise<number | null> {
  o.tracker.since ??= o.now;
  if (!queueExpired(o.tracker.since, o.now, o.limitMs)) return null;
  const minutes = Math.round(o.limitMs / MS_PER_MINUTE);
  tripGpuQueueBreaker(minutes);
  if (o.canDelete ?? true) await deleteTimedOutKernel(o.auth, o.slug);
  return minutes;
}

/** Chờ kernel xong/lỗi tới `deadline` (ms epoch); lỗi poll thoáng qua giữ trạng thái cũ, không tính vào hàng chờ. `onPhase` gọi khi đổi trạng thái. */
export async function waitKernel(auth: KaggleAuth, slug: string, o: WaitKernelOptions): Promise<WaitKernelResult> {
  const gpu = o.gpu ?? true;
  const limitMs = (o.queueTimeoutMinutes ?? queueTimeoutMinutes()) * MS_PER_MINUTE;
  const now = o.now ?? Date.now;
  const wait = o.sleep ?? sleep;
  const tracker: { since: number | null } = { since: null };
  // Đã từng thấy "running" thì khoá hẳn hạn hàng chờ cho kernel này — không poll lỗi/trạng thái lạ nào đưa nó trở lại.
  let sawRunning = false;
  let last: KernelPhase | null = null;
  while (now() < o.deadline) {
    const polled = await pollKernel(auth, slug);
    if (polled.ok) {
      const { phase, message, cancelled } = polled;
      if (phase !== last) o.onPhase?.(phase);
      last = phase;
      if (phase === "done" || phase === "failed") return { phase, message, cancelled };
      if (phase === "running") sawRunning = true;
      if (gpu && phase === "queued" && !sawRunning) {
        const queueMinutes = await expireQueuedKernel({ auth, slug, tracker, now: now(), limitMs });
        if (queueMinutes !== null) return { phase: "queue-timeout", message: "", queueMinutes };
      }
    }
    await wait(o.pollMs ?? POLL_MS);
  }
  return { phase: "timeout", message: "" };
}

/**
 * Cộng `seconds` giây GPU vào ai_usage (model "_kaggle_gpu", `calls` = số PHÚT) theo ngày UTC cho quota; có `job` thì ghi
 * thêm một dòng ai_job_usage (ngày giờ VN) để trang `/studio/ai` thấy GPU theo việc.
 */
export async function recordGpuUsage(seconds: number, day = new Date().toISOString().slice(0, 10), job?: AiJobId): Promise<void> {
  const minutes = gpuMinutes(seconds);
  if (!minutes || !process.env.DATABASE_URL) return;

  if (job) {
    const call = { job, provider: LOCAL_PROVIDER, model: "kaggle-gpu", ok: true, limited: false, durationMs: seconds * MS_PER_SECOND, gpuSeconds: seconds };
    recordJobUsage(buildUsageDelta(call), buildCallLogRow(call));
  }
  await db()
    .insert(aiUsage)
    .values({ day, model: KAGGLE_GPU_USAGE_MODEL, calls: minutes })
    .onConflictDoUpdate({ target: [aiUsage.day, aiUsage.model], set: { calls: sql`${aiUsage.calls} + ${minutes}` } })
    .catch((e) => console.warn("⚠ Không ghi được giờ GPU Kaggle:", e instanceof Error ? e.message : e));
}

/** Tổng phút GPU app đã ghi từ ngày `sinceDay` (UTC, yyyy-mm-dd). */
export async function gpuMinutesSince(sinceDay: string): Promise<number> {
  const rows = await db().select({ calls: aiUsage.calls }).from(aiUsage).where(and(eq(aiUsage.model, KAGGLE_GPU_USAGE_MODEL), sql`${aiUsage.day} >= ${sinceDay}`));
  return rows.reduce((n, r) => n + r.calls, 0);
}

export type I2vEvents = {
  /** Đổi giai đoạn: "upload" | "queued" | "running" | "download". */
  stage?: (stage: "upload" | "queued" | "running" | "download", detail?: string) => void;
  /** Kết quả từng clip đọc được từ log khi kernel còn chạy (Kaggle cho xem log dở). */
  partial?: (results: ClipResult[]) => void;
  /** Một clip tải về xong. */
  clip?: (r: ClipResult & { file: string }) => void;
  log?: (text: string) => void;
};

/** Phiên đã đẩy lên Kaggle, chờ lấy kết quả. */
export type I2vSession = { kernelSlug: string; datasetSlug: string; kernelUrl: string; startedAt: number; ids: number[] };

export type I2vOutcome = {
  /** id cảnh → file mp4 đã tải về. Rỗng khi lỗi. */
  clips: Map<number, string>;
  results: ClipResult[];
  /** Lý do không có clip (hoặc thiếu một phần); null = ổn. */
  reason: string | null;
  kernelUrl: string | null;
  model: string | null;
  gpuSeconds: number;
};

const empty = (reason: string, kernelUrl: string | null = null, gpuSeconds = 0): I2vOutcome => ({ clips: new Map(), results: [], reason, kernelUrl, model: null, gpuSeconds });

const FAILURE_TEXT = {
  "no-gpu": "Kaggle không cấp GPU (tài khoản cần xác minh số điện thoại) — dùng ảnh tĩnh",
  "no-internet": "Kaggle không cấp internet (cần xác minh số điện thoại) — dùng ảnh tĩnh",
} as const;

/** Lý do hiển thị khi kernel lỗi: thiếu GPU/internet có câu riêng, còn lại kèm thông báo của Kaggle. */
function failureText(kind: ReturnType<typeof kernelFailureKind>, message: string): string {
  if (kind !== "other") return FAILURE_TEXT[kind];
  return `Kernel Kaggle lỗi${message ? `: ${message.slice(0, 120)}` : ""} — dùng ảnh tĩnh`;
}

/** Bước 1: upload dataset (ảnh + manifest) và push kernel. Không ném — lỗi trả { error }. */
/**
 * Cấu hình để kernel POST tiến độ về app. Thiếu I2V_PROGRESS_TOKEN thì trả undefined —
 * kernel chạy y như cũ, chỉ là không có tiến độ trực tiếp (không phải lỗi).
 */
export function progressConfig(slug: string, videoId: number, total: number) {
  const token = process.env.I2V_PROGRESS_TOKEN?.trim();
  // Dùng WEB_URL dùng chung (đã có mặc định): Actions KHÔNG đặt biến WEB_URL, đọc thẳng process.env thì
  // tính năng im lặng không bao giờ chạy dù đã đặt token.
  return token ? { url: `${WEB_URL.replace(/\/$/, "")}/api/i2v/progress`, token, slug, videoId, total } : undefined;
}

/** Hỏi app xem kernel đang tới đâu (kernel tự báo về). Lỗi/chưa có thì null — chỉ là thông tin phụ. */
export async function fetchProgress(slug: string, signal?: AbortSignal): Promise<I2vProgressState | null> {
  try {
    const requestTimeout = AbortSignal.timeout(PROGRESS_TIMEOUT_MS);
    const progressResponse = await fetch(`${WEB_URL.replace(/\/$/, "")}/api/i2v/progress?slug=${encodeURIComponent(slug)}`, { signal: signal ? AbortSignal.any([signal, requestTimeout]) : requestTimeout });
    return progressResponse.ok ? ((await progressResponse.json()) as I2vProgressState) : null;
  } catch {
    return null;
  }
}

type I2vRunRequest = {
  videoId: number;
  dir: string;
  jobs: (ClipJob & { file: string })[];
  model?: ModelSpec;
  events?: I2vEvents;
  timeoutMinutes?: number;
  disposableKernel?: boolean;
};

// Ownership is process-local. Resumed sessions cannot authorize deleting a notebook.
const ownedDisposableKernels = new WeakMap<I2vSession, { username: string; kernelSlug: string; datasetSlug: string }>();

/** Xoá kernel Kaggle quá hạn để nó không chiếm slot GPU nữa; lỗi xoá chỉ cảnh báo, không ném. */
export async function deleteTimedOutKernel(auth: KaggleAuth, kernelSlug: string): Promise<void> {
  try {
    const deletionResponse = await fetch(KERNEL_DELETE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ userName: auth.username, kernelSlug }),
      signal: AbortSignal.timeout(CLEANUP_TIMEOUT_MS),
    });
    if (!deletionResponse.ok) throw new Error(`HTTP ${deletionResponse.status}`);
    const deletion: { errorMessage?: string } = await deletionResponse.json();
    if (deletion.errorMessage) throw new Error(deletion.errorMessage);
  } catch (error) {
    console.warn(`Kaggle timeout cleanup failed for ${kernelSlug}: ${String(error)}`);
  }
}

/** Kernel của mình kẹt `queued`/`running` lâu hơn ngần này là mồ côi: job GitHub tối đa 6 giờ, và huỷ job KHÔNG huỷ kernel. */
const ORPHAN_KERNEL_HOURS = 7;
const MINUTES_PER_HOUR = 60;
const MS_PER_HOUR = MINUTES_PER_HOUR * MS_PER_MINUTE;

/** Kernel mồ côi: của mình, mang tiền tố `mts-`, còn chiếm slot và chạy lâu hơn `ORPHAN_KERNEL_HOURS`. */
export function orphanKernelSlugs(
  kernels: { ref?: string; lastRunTime?: string }[],
  running: Set<string>,
  now = Date.now(),
  hours = ORPHAN_KERNEL_HOURS,
): string[] {
  return kernels.flatMap((kernel) => {
    const slug = kernel.ref?.split("/").pop();
    if (!slug?.startsWith("mts-") || !running.has(slug)) return [];
    const startedAt = Date.parse(kernel.lastRunTime ?? "");
    return Number.isFinite(startedAt) && now - startedAt > hours * MS_PER_HOUR ? [slug] : [];
  });
}

/**
 * Dọn kernel mồ côi trước khi đẩy kernel mới. Kaggle chỉ cho 2 kernel GPU cùng lúc và huỷ job GitHub không huỷ kernel,
 * nên một job bị huỷ để lại kernel `queued` chiếm slot vô thời hạn (5/12/2026: kernel TTS kẹt 15 giờ làm mọi lượt GPU
 * sau đó phải xếp hàng). Lỗi ở đây chỉ cảnh báo — không được chặn lượt dựng.
 */
export async function reapOrphanKernels(auth: KaggleAuth): Promise<string[]> {
  try {
    const kernels = await api<{ ref?: string; lastRunTime?: string }[]>(auth, `kernels/list?user=${auth.username}&sortBy=dateRun&pageSize=40`);
    const candidates = Array.isArray(kernels) ? kernels : [];
    const running = new Set<string>();
    for (const kernel of candidates) {
      const slug = kernel.ref?.split("/").pop();
      if (!slug?.startsWith("mts-")) continue;
      const { phase } = await kernelState(auth, slug).catch(() => ({ phase: "done" as KernelPhase }));
      if (phase === "queued" || phase === "running") running.add(slug);
    }
    const orphans = orphanKernelSlugs(candidates, running);
    for (const slug of orphans) {
      await deleteTimedOutKernel(auth, slug);
      console.log(`  Dọn kernel Kaggle mồ côi (chiếm slot GPU từ job cũ): ${slug}`);
    }
    return orphans;
  } catch (e) {
    console.warn("⚠ Không dọn được kernel Kaggle mồ côi:", e instanceof Error ? e.message : e);
    return [];
  }
}

/** Start a private I2V kernel. Optional callers can set a lower time budget and avoid waiting for a free slot. */
export async function startI2v(o: I2vRunRequest): Promise<{ session: I2vSession } | { error: string }> {
  const auth = kaggleAuth();
  if (!auth) return { error: "Thiếu KAGGLE_API_TOKEN / KAGGLE_USERNAME" };
  const stamp = Date.now();
  const nonce = o.disposableKernel ? randomBytes(DISPOSABLE_SLUG_NONCE_BYTES).toString("hex") : null;
  const datasetSlug = nonce ? `mts-art-data-${nonce}` : kaggleSlug("data", o.videoId, stamp);
  const kernelSlug = nonce ? `mts-art-run-${nonce}` : kaggleSlug("run", o.videoId, stamp);
  try {
    o.events?.stage?.("upload", `${o.jobs.length} ảnh`);
    const manifestFile = path.join(o.dir, `i2v-manifest-${nonce ?? stamp}.json`);
    await writeFile(manifestFile, JSON.stringify(buildManifest(manifestJobs(o.jobs), 42, o.model, progressConfig(kernelSlug, o.videoId, o.jobs.length))));
    await createDataset(auth, {
      slug: datasetSlug,
      title: datasetSlug,
      files: datasetFiles({ name: "manifest.json", path: manifestFile }, o.jobs),
    });
    const kernelUrl = await pushKernel(auth, {
      slug: kernelSlug, title: kernelSlug, datasetSlug,
      timeoutMinutes: o.timeoutMinutes,
      retry: o.timeoutMinutes ? { tries: 1 } : undefined,
    });
    o.events?.stage?.("queued", kernelUrl);
    const session = { kernelSlug, datasetSlug, kernelUrl, startedAt: Date.now(), ids: o.jobs.map((job) => job.id) };
    if (nonce) ownedDisposableKernels.set(session, { username: auth.username, kernelSlug, datasetSlug });
    return { session };
  } catch (e) {
    await deleteDataset(auth, datasetSlug);
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Tham số `finishI2v`: phiên đã đẩy + nơi tải, hạn chờ tổng; `QueueGuardClock` cho hạn hàng chờ GPU + đồng hồ giả (test). */
export type FinishI2vRequest = { session: I2vSession; dir: string; deadline: number; prefix?: string; events?: I2vEvents } & QueueGuardClock;

/**
 * Bước 2: chờ kernel xong (tối đa `deadline` ms epoch), tải clip về `dir`, ghi giờ GPU. Không ném.
 * Hết hạn / lỗi / thiếu GPU → `clips` rỗng (hoặc chỉ những clip đã xong) kèm `reason`.
 */
export async function finishI2v(o: FinishI2vRequest): Promise<I2vOutcome> {
  const auth = kaggleAuth();
  const { session } = o;
  if (!auth) return empty("Thiếu KAGGLE_API_TOKEN / KAGGLE_USERNAME");
  const ev = o.events;
  const owned = ownedDisposableKernels.get(session);
  if (owned && owned.username !== auth.username) return empty("Tài khoản Kaggle đã thay đổi");
  const now = o.now ?? Date.now;
  const wait = o.sleep ?? sleep;
  const limitMs = (o.queueTimeoutMinutes ?? queueTimeoutMinutes()) * MS_PER_MINUTE;
  const tracker: { since: number | null } = { since: null };
  const pollSignal = owned ? AbortSignal.timeout(Math.max(0, o.deadline - now())) : undefined;
  try {
    let phase: KernelPhase = "queued";
    let message = "";
    let lastPhase: KernelPhase | null = null;
    let lastLive: string | null = null;
    // Đã từng thấy "running" thì khoá hẳn hạn hàng chờ cho kernel này (như waitKernel).
    let sawRunning = false;
    while (now() < o.deadline) {
      const polled = await pollKernel(auth, session.kernelSlug, pollSignal);
      // Lỗi poll thoáng qua: giữ `phase` lần đọc thật gần nhất, không đếm vào hàng chờ, không coi là "queued".
      if (polled.ok) {
        phase = polled.phase;
        message = polled.message;
        if (phase !== lastPhase && (phase === "queued" || phase === "running")) ev?.stage?.(phase, phase);
        lastPhase = phase;
        if (phase === "running") sawRunning = true;
        if (phase === "queued" && !sawRunning) {
          const queueMinutes = await expireQueuedKernel({ auth, slug: session.kernelSlug, tracker, now: now(), limitMs, canDelete: Boolean(owned) });
          if (queueMinutes !== null) return empty(queueTimeoutNotice(queueMinutes, "ảnh tĩnh"), session.kernelUrl, Math.round((now() - session.startedAt) / MS_PER_SECOND));
        }
      }
      if (phase === "done" || phase === "failed") break;
      if (phase === "running" && ev?.partial) await kernelOutput(auth, session.kernelSlug, pollSignal).then((out) => ev.partial?.(parseClipLog(out.log)), () => {});
      // Log Kaggle rỗng cho tới khi kernel xong, nên tiến độ trong lúc chạy chỉ có từ đường kernel tự báo về.
      if (phase === "running") {
        const live = await fetchProgress(session.kernelSlug, pollSignal);
        const line = live ? progressLine(live) : null;
        if (line && line !== lastLive) {
          lastLive = line;
          ev?.log?.(line);
        }
      }
      await wait(owned ? Math.max(0, Math.min(POLL_MS, o.deadline - now())) : POLL_MS);
    }
    const gpuSeconds = Math.round((now() - session.startedAt) / MS_PER_SECOND);
    if (phase !== "done" && phase !== "failed") {
      if (owned) await deleteTimedOutKernel(auth, owned.kernelSlug);
      return empty(`Kaggle quá hạn chờ (${Math.round((o.deadline - session.startedAt) / MS_PER_MINUTE)} phút) — dùng ảnh tĩnh`, session.kernelUrl, gpuSeconds);
    }

    const out = await kernelOutput(auth, session.kernelSlug);
    const results = parseClipLog(out.log);
    if (phase === "failed" && !results.some((r) => r.ok)) {
      await recordGpuUsage(gpuSeconds, undefined, "render");
      return empty(failureText(kernelFailureKind(out.log), message), session.kernelUrl, gpuSeconds);
    }

    ev?.stage?.("download");
    const clips = new Map<number, string>();
    for (const r of results.filter((x) => x.ok)) {
      const remote = out.files.find((f) => f.fileName === `clip-${r.id}.mp4`);
      if (!remote) continue;
      const file = path.join(o.dir, `${o.prefix ?? "i2v"}-clip-${r.id}.mp4`);
      await downloadTo(remote.url, file);
      clips.set(r.id, file);
      ev?.clip?.({ ...r, file });
    }
    const model = await modelOf(out);
    await recordGpuUsage(gpuSeconds, undefined, "render");
    const missing = session.ids.length - clips.size;
    return { clips, results, reason: missing ? `${missing}/${session.ids.length} clip không tạo được — cảnh đó dùng ảnh tĩnh` : null, kernelUrl: session.kernelUrl, model, gpuSeconds };
  } catch (e) {
    return empty(`Lỗi Kaggle: ${e instanceof Error ? e.message : e}`, session.kernelUrl);
  } finally {
    await deleteDataset(auth, owned?.datasetSlug ?? session.datasetSlug, owned ? AbortSignal.timeout(CLEANUP_TIMEOUT_MS) : undefined);
  }
}

/** Tên model/GPU từ results.json của kernel (nếu đã được liệt kê trong output). */
async function modelOf(out: KernelOutput): Promise<string | null> {
  const f = out.files.find((x) => x.fileName === "results.json");
  if (!f) return null;
  try {
    const j = (await (await fetch(f.url, { signal: AbortSignal.timeout(30_000) })).json()) as { model?: string; gpu?: string };
    return [j.model, j.gpu].filter(Boolean).join(" · ") || null;
  } catch {
    return null;
  }
}

/** Đẩy + chờ + tải trong một lần (CLI kaggle-test). */
export async function runI2v(o: I2vRunRequest): Promise<I2vOutcome> {
  const started = await startI2v(o);
  if ("error" in started) return empty(started.error);
  return finishI2v({ session: started.session, dir: o.dir, deadline: started.session.startedAt + (o.timeoutMinutes ?? KERNEL_TIMEOUT_MINUTES) * MS_PER_MINUTE, events: o.events });
}
