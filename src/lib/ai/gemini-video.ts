// QC AI (Task 9 §8.2): Gemini xem bản proxy của video theo cửa sổ ~10 phút, chấm 8 tiêu chí + liệt kê lỗi.
// Đường gọi theo thứ tự: Gemini CLI (gói Google AI Pro, đọc file qua `@<path>`) → Gemini API (Files API,
// media_resolution thấp) — dự phòng khi chưa có gói Pro hoặc CLI lỗi/hết quota.
import { createPartFromUri, GoogleGenAI, PartMediaResolutionLevel } from "@google/genai";
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import { loadSecrets } from "@/lib/secrets";
import { cliReady, CliProvider, extractJson } from "./cli";
import { QuotaExhaustedError } from "./gemini";
import { GEMINI_QUALITY } from "./index";
import type { Route } from "./routing";

/** Một đoạn thời gian tuyệt đối của video (giây, từ 0). */
export type QcWindow = { from: number; to: number };

const DEFAULT_WINDOW_SECONDS = 600;

/**
 * Chia một video dài `seconds` giây thành các cửa sổ liên tiếp ~`windowSeconds` giây (mặc định 600 = 10 phút)
 * để QC AI xem từng đoạn (mốc lỗi chính xác hơn, vừa giới hạn kích thước file gửi Gemini) — phủ kín, không hở
 * không trùng; cửa sổ cuối co lại cho vừa đúng cuối video, chia hết thì không sinh thêm cửa sổ rỗng.
 */
export function qcWindows(seconds: number, windowSeconds = DEFAULT_WINDOW_SECONDS): QcWindow[] {
  const windows: QcWindow[] = [];
  for (let from = 0; from < seconds; from += windowSeconds) windows.push({ from, to: Math.min(from + windowSeconds, seconds) });
  return windows;
}

/** Đầu vào chấm một cửa sổ: bản proxy đã cắt đúng cửa sổ đó, khung thời gian gốc (để cộng vào mốc lỗi), ngữ cảnh kênh. */
export type VideoReviewInput = { proxy: string; window: QcWindow; context: string };

/** Tham số `reviewVideoWindow`: đầu vào chấm một cửa sổ + chuỗi route Gemini đã cấu hình cho vai QC. */
export type ReviewVideoWindowParams = VideoReviewInput & { routes: Route[] };

/**
 * Hai đường gọi Gemini xem video — tách ra để test tiêm route giả, không gọi CLI/API thật.
 * Mỗi hàm trả JSON thô (chưa kẹp điểm/cộng mốc thời gian), ném lỗi khi route đó không dùng được.
 */
export type GeminiVideoDeps = {
  geminiCli: (route: Route, input: VideoReviewInput) => Promise<unknown>;
  geminiApi: (route: Route, input: VideoReviewInput) => Promise<unknown>;
};

/** Route chưa sẵn sàng để gọi (chưa đăng nhập gói, máy không có CLI) — KHÔNG tính là một lần thử thất bại: bỏ qua lặng lẽ, sang route kế tiếp, không tính vào mẫu số khi xét "mọi route hết quota". */
export class RouteUnavailableError extends Error {}

const REVIEW_SYSTEM =
  "Bạn là QC AI của một kênh YouTube kể chuyện bằng video dựng từ ảnh/clip minh hoạ + giọng đọc + nhạc/SFX/phụ đề. " +
  "Xem đúng đoạn video được giao, chấm điểm trung thực theo đúng những gì thấy/nghe được, không bịa lỗi không có.";

/** Prompt tiếng Việt yêu cầu Gemini chấm 8 tiêu chí + liệt kê lỗi, mốc thời gian TÍNH TỪ ĐẦU ĐOẠN (code cộng `window.from` sau). */
function buildReviewPrompt(context: string, window: QcWindow): string {
  return [
    `Ngữ cảnh kênh: ${context}`,
    `Đây là MỘT ĐOẠN của video dài ${(window.to - window.from).toFixed(1)} giây (một cửa sổ QC, không phải toàn bộ video).`,
    `Chấm điểm 0-100 cho từng tiêu chí: ${QC_CRITERIA.join(", ")}.`,
    "Tiêu chí không áp dụng được cho đoạn này (ví dụ characterConsistency khi đoạn chỉ có bản đồ/tư liệu, không có nhân vật) → trả null cho tiêu chí đó, KHÔNG chấm đại một số.",
    "Liệt kê lỗi cụ thể (issues) nếu có; mốc thời gian TÍNH TỪ GIÂY 0 CỦA ĐOẠN NÀY (không phải mốc trong video gốc).",
    'Trả lời CHỈ một object JSON, đúng khuôn: {"scores": {<mỗi tiêu chí trên>: number|null}, "issues": [{"at": number, "until": number, "criterion": string, "severity": "major"|"minor", "note": string, "suggestion": string}]}',
  ].join("\n");
}

const SCORE_MIN = 0;
const SCORE_MAX = 100;

/** Số hữu hạn trong [`SCORE_MIN`, `SCORE_MAX`] giữ nguyên, ngoài khoảng bị kẹp về biên; không phải số hữu hạn (thiếu/null/chữ) → null (tiêu chí không áp dụng). */
function clampScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(SCORE_MAX, Math.max(SCORE_MIN, value)) : null;
}

function scoresOf(raw: unknown): Record<QcCriterion, number | null> {
  const scores = isPlainObject(raw) && isPlainObject(raw.scores) ? raw.scores : {};
  return Object.fromEntries(QC_CRITERIA.map((criterion) => [criterion, clampScore(scores[criterion])])) as Record<QcCriterion, number | null>;
}

const CRITERIA_SET = new Set<string>(QC_CRITERIA);

/**
 * Một lỗi JSON thô → `QcIssue` ở mốc tuyệt đối (cộng `window.from`). Luật kẹp/bỏ theo đúng mốc TƯƠNG ĐỐI
 * trong cửa sổ (trước khi cộng `from`), `windowLen = window.to - window.from`:
 * - `at` ngoài [0, windowLen] (Gemini chỉ cửa sổ này nhưng trỏ ra ngoài, vd mốc của cửa sổ khác) → BỎ cả issue.
 * - `until` bị kẹp vào [`at`, windowLen] (không cho kết thúc trước khi bắt đầu, không vượt quá cửa sổ) — vd
 *   `{at:50, until:10}` (until < at) → kẹp lên thành `until = at = 50`, GIỮ issue (không bỏ); đây là lựa chọn
 *   đã chốt (ghi trong task-9-report.md): coi `until` nhỏ hơn `at` là Gemini ghi nhầm chiều, không phải issue
 *   vô nghĩa cần loại — độ dài 0 giây vẫn định vị được đúng mốc `at`. Hàm vẫn kiểm `until < at` sau kẹp như một
 *   bất biến phòng thủ (không thể xảy ra với công thức Math.max trên, nhưng giữ lại để khỏi lặng lẽ trả issue sai
 *   nếu công thức kẹp đổi sau này) — xảy ra thì BỎ issue thay vì trả mốc sai.
 * - `criterion` lạ (không thuộc 8 tiêu chí) hoặc `at`/`until` không phải số hữu hạn → BỎ issue.
 */
function issueOf(raw: unknown, window: QcWindow): QcIssue | null {
  const rawIssue = (raw ?? {}) as Record<string, unknown>;
  const at = Number(rawIssue.at);
  const rawUntil = Number(rawIssue.until);
  if (!Number.isFinite(at) || !Number.isFinite(rawUntil)) return null;
  const windowLen = window.to - window.from;
  if (at < 0 || at > windowLen) return null;
  if (typeof rawIssue.criterion !== "string" || !CRITERIA_SET.has(rawIssue.criterion)) return null;
  const until = Math.min(windowLen, Math.max(at, rawUntil));
  if (until < at) return null;
  return {
    at: at + window.from,
    until: until + window.from,
    criterion: rawIssue.criterion as QcCriterion,
    severity: rawIssue.severity === "major" ? "major" : "minor",
    note: typeof rawIssue.note === "string" ? rawIssue.note : "",
    suggestion: typeof rawIssue.suggestion === "string" ? rawIssue.suggestion : "",
  };
}

function issuesOf(raw: unknown, window: QcWindow): QcIssue[] {
  const issues = isPlainObject(raw) ? raw.issues : undefined;
  return (Array.isArray(issues) ? issues : []).map((issue) => issueOf(issue, window)).filter((issue): issue is QcIssue => issue !== null);
}

/** Object JSON thường (không phải mảng/null) — loại `[]`/`null` trước khi đọc field `scores`/`issues`. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Gemini bịa field, trả mảng rỗng, hoặc trả object không có field nào đúng khuôn (vd `{"result":1}`) → coi là lỗi hình dạng, KHÔNG phải một verdict hợp lệ "mọi tiêu chí N/A". */
export class QcShapeError extends Error {}

/**
 * Chặn JSON rỗng/sai khuôn trước khi coi là verdict hợp lệ: thiếu object `scores` hẳn, HOẶC verdict rốt cuộc
 * không có gì (mọi tiêu chí null VÀ không có issue nào) — cả hai đều là dấu hiệu Gemini trả rác, không phải
 * một cửa sổ hợp lệ toàn cảnh N/A (cửa sổ N/A thật vẫn luôn có ít nhất vài tiêu chí số hoặc một issue).
 */
function assertValidShape(raw: unknown, scores: Record<QcCriterion, number | null>, issues: QcIssue[]): void {
  if (!isPlainObject(raw) || !isPlainObject(raw.scores)) throw new QcShapeError('Gemini trả JSON QC không đúng khuôn: thiếu object "scores".');
  if (issues.length === 0 && QC_CRITERIA.every((criterion) => scores[criterion] === null)) {
    throw new QcShapeError("Gemini trả JSON QC rỗng: mọi tiêu chí null và không có issue nào — không phải verdict hợp lệ.");
  }
}

/** JSON thô (schema lỏng, Gemini có thể bịa field/tiêu chí) → `QcWindowVerdict` đã kẹp điểm + mốc tuyệt đối; ném `QcShapeError` nếu rỗng/sai khuôn. */
function toVerdict(raw: unknown, window: QcWindow): QcWindowVerdict {
  const scores = scoresOf(raw);
  const issues = issuesOf(raw, window);
  assertValidShape(raw, scores, issues);
  return { scores, issues };
}

const API_QUOTA_PATTERN = /\b429\b|RESOURCE_EXHAUSTED|quota exceeded/i;

/**
 * Lỗi Gemini API (Files API hoặc `generateContent`) → lỗi đã phân loại: `429`/`RESOURCE_EXHAUSTED` (hết lượt)
 * quy về `QuotaExhaustedError` để pipeline dừng chờ lượt sau; lỗi khác giữ nguyên nguyên bản.
 * @param e Lỗi gốc ném ra từ SDK `@google/genai` (upload / poll / generateContent).
 * @returns `QuotaExhaustedError` nếu là lỗi hết lượt, ngược lại trả lại `e` (ép về `Error` nếu chưa phải).
 */
export function classifyGeminiApiError(e: unknown): Error {
  const message = e instanceof Error ? e.message : String(e);
  if (API_QUOTA_PATTERN.test(message)) return new QuotaExhaustedError(`Gemini API hết lượt: ${message}`);
  return e instanceof Error ? e : new Error(message);
}

/** Gemini CLI (gói Google AI Pro): đọc file video qua tham chiếu `@<path>` (xem `attachFileReference` ở `cli.ts`). */
export async function defaultGeminiCli(route: Route, review: VideoReviewInput): Promise<unknown> {
  if (!cliReady("gemini")) throw new RouteUnavailableError("Máy này không chạy được Gemini CLI (không có CLI trong PATH — chỉ chạy ở GitHub Actions).");
  await loadSecrets();
  const cred = process.env.GEMINI_OAUTH_CREDS;
  if (!cred) throw new RouteUnavailableError("Chưa đăng nhập Gemini CLI (gói Google AI Pro) — thiếu GEMINI_OAUTH_CREDS.");
  const provider = new CliProvider("gemini", cred, route.model);
  const text = await provider.generateText({ system: REVIEW_SYSTEM, prompt: buildReviewPrompt(review.context, review.window), tier: "quality" }, review.proxy);
  return extractJson(text);
}

/** 10 phút, tính bằng milli giây — trần chờ ACTIVE và trần `generateContent` (video dài, Gemini xử lý lâu). */
const TEN_MINUTES_MS = 600_000;
const FILE_POLL_TIMEOUT_MS = TEN_MINUTES_MS;
const FILE_POLL_INITIAL_DELAY_MS = 2_000;
const FILE_POLL_MAX_DELAY_MS = 15_000;
const GENERATE_TIMEOUT_MS = TEN_MINUTES_MS;
/** Model Gemini API mặc định khi route không chỉ định: model "quality" đầu trong danh sách đã cấu hình chung (`src/lib/ai/index.ts`), không tự đặt tên model mới riêng cho QC. */
const DEFAULT_GEMINI_VIDEO_MODEL = process.env.GEMINI_VIDEO_MODEL || GEMINI_QUALITY[0];

/** Chờ Gemini xử lý xong file đã upload (PROCESSING → ACTIVE), tối đa {@link FILE_POLL_TIMEOUT_MS} với backoff tăng dần (đỡ dội API khi file lớn xử lý lâu). */
async function waitForActiveFile(client: GoogleGenAI, name: string) {
  const deadline = Date.now() + FILE_POLL_TIMEOUT_MS;
  let delayMs = FILE_POLL_INITIAL_DELAY_MS;
  while (true) {
    const file = await client.files.get({ name });
    if (file.state === "ACTIVE") return file;
    if (file.state === "FAILED") throw new Error("Gemini xử lý file video thất bại.");
    if (Date.now() >= deadline) throw new Error("Gemini xử lý file video quá lâu, bỏ qua cửa sổ này.");
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(FILE_POLL_MAX_DELAY_MS, delayMs * 2);
  }
}

/**
 * Gemini API (Files API, dự phòng khi chưa có gói Pro): upload bản proxy, chờ ACTIVE, chấm với
 * `media_resolution` thấp, rồi xoá file — upload nằm trong `try` nên hễ đã có `name` thì luôn dọn dẹp dù
 * bước sau lỗi ở đâu; lỗi 429/hết quota được quy về `QuotaExhaustedError` để pipeline biết dừng chờ lượt sau.
 */
export async function defaultGeminiApi(route: Route, review: VideoReviewInput): Promise<unknown> {
  await loadSecrets();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new RouteUnavailableError("Thiếu GEMINI_API_KEY.");
  const client = new GoogleGenAI({ apiKey });
  let uploadedName: string | undefined;
  try {
    const uploaded = await client.files.upload({ file: review.proxy, config: { mimeType: "video/mp4" } });
    uploadedName = uploaded.name;
    if (!uploadedName) throw new Error("Gemini không trả tên file đã upload.");
    const active = await waitForActiveFile(client, uploadedName);
    if (!active.uri || !active.mimeType) throw new Error("Gemini không trả URI file đã xử lý.");
    const generated = await client.models.generateContent({
      model: route.model || DEFAULT_GEMINI_VIDEO_MODEL,
      contents: [
        { role: "user", parts: [createPartFromUri(active.uri, active.mimeType, PartMediaResolutionLevel.MEDIA_RESOLUTION_LOW), { text: buildReviewPrompt(review.context, review.window) }] },
      ],
      config: { responseMimeType: "application/json", abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS) },
    });
    return extractJson(generated.text ?? "");
  } catch (e) {
    throw classifyGeminiApiError(e);
  } finally {
    if (uploadedName) await client.files.delete({ name: uploadedName }).catch(() => {});
  }
}

const DEFAULT_DEPS: GeminiVideoDeps = { geminiCli: defaultGeminiCli, geminiApi: defaultGeminiApi };

/** Route nào gọi được hàm nào trong `deps` — route với provider khác (lỗi cấu hình sổ nhân sự) bị bỏ qua, không thử gọi. */
function callOf(deps: GeminiVideoDeps, route: Route): ((route: Route, input: VideoReviewInput) => Promise<unknown>) | null {
  if (route.provider === "gemini-cli") return deps.geminiCli;
  if (route.provider === "gemini") return deps.geminiApi;
  return null;
}

/**
 * Chấm một cửa sổ video bằng Gemini: thử từng route theo thứ tự đã cấu hình cho vai QC (`gemini-cli` gói Pro
 * trước, `gemini` API dự phòng). Route chưa sẵn sàng (`RouteUnavailableError` — chưa đăng nhập/không có CLI)
 * bị bỏ qua lặng lẽ, KHÔNG tính vào số route đã thử; route lỗi thật thì tính và sang route kế tiếp. Chỉ ném
 * `QuotaExhaustedError` khi CÓ ÍT NHẤT một route đã thử và TẤT CẢ route đã thử đều hết quota (để pipeline giữ
 * lại các cửa sổ đã chấm, đánh dấu skip phần còn lại — Task 10). `deps` mặc định gọi CLI/API thật; test tiêm
 * route giả để không gọi mạng/CLI.
 */
export async function reviewVideoWindow(params: ReviewVideoWindowParams, deps: GeminiVideoDeps = DEFAULT_DEPS): Promise<QcWindowVerdict> {
  const review: VideoReviewInput = { proxy: params.proxy, window: params.window, context: params.context };
  const chain = params.routes.map((route) => ({ route, call: callOf(deps, route) })).filter((x): x is { route: Route; call: NonNullable<typeof x.call> } => x.call !== null);
  if (!chain.length) throw new Error("Vai QC chưa có route Gemini nào (gemini-cli / gemini) để xem video.");
  let attempted = 0;
  let quotaCount = 0;
  let lastError: unknown;
  for (const { route, call } of chain) {
    try {
      const raw = await call(route, review);
      return toVerdict(raw, params.window);
    } catch (e) {
      if (e instanceof RouteUnavailableError) {
        lastError ??= e;
        continue;
      }
      attempted++;
      lastError = e;
      if (e instanceof QuotaExhaustedError) quotaCount++;
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  if (attempted > 0 && quotaCount === attempted) throw new QuotaExhaustedError(`Gemini hết lượt ở mọi route QC cho cửa sổ này. (${detail})`);
  throw lastError instanceof Error ? lastError : new Error(detail);
}
