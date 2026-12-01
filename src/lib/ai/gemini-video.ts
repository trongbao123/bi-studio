// QC AI (Task 9 §8.2): Gemini xem bản proxy của video theo cửa sổ ~10 phút, chấm 8 tiêu chí + liệt kê lỗi.
// Đường gọi theo thứ tự: Gemini CLI (gói Google AI Pro, đọc file qua `@<path>`) → Gemini API (Files API,
// media_resolution thấp) — dự phòng khi chưa có gói Pro hoặc CLI lỗi/hết quota.
import { createPartFromUri, GoogleGenAI, PartMediaResolutionLevel } from "@google/genai";
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import { loadSecrets } from "@/lib/secrets";
import { CliProvider, extractJson } from "./cli";
import { QuotaExhaustedError } from "./gemini";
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
  const scores = (raw as { scores?: Record<string, unknown> } | null)?.scores ?? {};
  return Object.fromEntries(QC_CRITERIA.map((criterion) => [criterion, clampScore(scores[criterion])])) as Record<QcCriterion, number | null>;
}

const CRITERIA_SET = new Set<string>(QC_CRITERIA);

/** Một lỗi JSON thô → `QcIssue` ở mốc tuyệt đối (cộng `from`); mốc không phải số hữu hạn hoặc tiêu chí lạ (AI bịa) → bỏ issue đó, không ném cho cả cửa sổ. */
function issueOf(raw: unknown, from: number): QcIssue | null {
  const rawIssue = (raw ?? {}) as Record<string, unknown>;
  const at = Number(rawIssue.at);
  const until = Number(rawIssue.until);
  if (!Number.isFinite(at) || !Number.isFinite(until)) return null;
  if (typeof rawIssue.criterion !== "string" || !CRITERIA_SET.has(rawIssue.criterion)) return null;
  return {
    at: Math.max(0, at) + from,
    until: Math.max(0, until) + from,
    criterion: rawIssue.criterion as QcCriterion,
    severity: rawIssue.severity === "major" ? "major" : "minor",
    note: typeof rawIssue.note === "string" ? rawIssue.note : "",
    suggestion: typeof rawIssue.suggestion === "string" ? rawIssue.suggestion : "",
  };
}

function issuesOf(raw: unknown, from: number): QcIssue[] {
  const issues = (raw as { issues?: unknown } | null)?.issues;
  return (Array.isArray(issues) ? issues : []).map((issue) => issueOf(issue, from)).filter((issue): issue is QcIssue => issue !== null);
}

/** JSON thô (schema lỏng, Gemini có thể bịa field/tiêu chí) → `QcWindowVerdict` đã kẹp điểm + mốc tuyệt đối. */
function toVerdict(raw: unknown, from: number): QcWindowVerdict {
  return { scores: scoresOf(raw), issues: issuesOf(raw, from) };
}

/** Gemini CLI (gói Google AI Pro): đọc file video qua tham chiếu `@<path>` (xem `attachFileReference` ở `cli.ts`). */
async function defaultGeminiCli(route: Route, review: VideoReviewInput): Promise<unknown> {
  await loadSecrets();
  const cred = process.env.GEMINI_OAUTH_CREDS;
  if (!cred) throw new Error("Chưa đăng nhập Gemini CLI (gói Google AI Pro) — thiếu GEMINI_OAUTH_CREDS.");
  const provider = new CliProvider("gemini", cred, route.model);
  const text = await provider.generateText({ system: REVIEW_SYSTEM, prompt: buildReviewPrompt(review.context, review.window), tier: "quality" }, review.proxy);
  return extractJson(text);
}

const FILE_POLL_ATTEMPTS = 30;
const FILE_POLL_DELAY_MS = 2000;
const DEFAULT_GEMINI_VIDEO_MODEL = "gemini-3.8-flash";

/** Chờ Gemini xử lý xong file đã upload (trạng thái chuyển từ PROCESSING sang ACTIVE) trước khi gọi `generateContent`. */
async function waitForActiveFile(client: GoogleGenAI, name: string) {
  for (let attempt = 0; attempt < FILE_POLL_ATTEMPTS; attempt++) {
    const file = await client.files.get({ name });
    if (file.state === "ACTIVE") return file;
    if (file.state === "FAILED") throw new Error("Gemini xử lý file video thất bại.");
    await new Promise((resolve) => setTimeout(resolve, FILE_POLL_DELAY_MS));
  }
  throw new Error("Gemini xử lý file video quá lâu, bỏ qua cửa sổ này.");
}

/** Gemini API (Files API, dự phòng khi chưa có gói Pro): upload bản proxy, chờ ACTIVE, chấm với `media_resolution` thấp, rồi xoá file. */
async function defaultGeminiApi(route: Route, review: VideoReviewInput): Promise<unknown> {
  await loadSecrets();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Thiếu GEMINI_API_KEY.");
  const client = new GoogleGenAI({ apiKey });
  const uploaded = await client.files.upload({ file: review.proxy, config: { mimeType: "video/mp4" } });
  if (!uploaded.name) throw new Error("Gemini không trả tên file đã upload.");
  try {
    const active = await waitForActiveFile(client, uploaded.name);
    if (!active.uri || !active.mimeType) throw new Error("Gemini không trả URI file đã xử lý.");
    const generated = await client.models.generateContent({
      model: route.model || DEFAULT_GEMINI_VIDEO_MODEL,
      contents: [
        { role: "user", parts: [createPartFromUri(active.uri, active.mimeType, PartMediaResolutionLevel.MEDIA_RESOLUTION_LOW), { text: buildReviewPrompt(review.context, review.window) }] },
      ],
      config: { responseMimeType: "application/json" },
    });
    return extractJson(generated.text ?? "");
  } finally {
    await client.files.delete({ name: uploaded.name }).catch(() => {});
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
 * trước, `gemini` API dự phòng) — route nào lỗi thì sang route kế tiếp; mọi route đều hết quota mới ném
 * `QuotaExhaustedError` (để pipeline giữ lại các cửa sổ đã chấm, đánh dấu skip phần còn lại — Task 10).
 * `deps` mặc định gọi CLI/API thật; test tiêm route giả để không gọi mạng/CLI.
 */
export async function reviewVideoWindow(params: ReviewVideoWindowParams, deps: GeminiVideoDeps = DEFAULT_DEPS): Promise<QcWindowVerdict> {
  const review: VideoReviewInput = { proxy: params.proxy, window: params.window, context: params.context };
  const chain = params.routes.map((route) => ({ route, call: callOf(deps, route) })).filter((x): x is { route: Route; call: NonNullable<typeof x.call> } => x.call !== null);
  if (!chain.length) throw new Error("Vai QC chưa có route Gemini nào (gemini-cli / gemini) để xem video.");
  let quotaCount = 0;
  let lastError: unknown;
  for (const { route, call } of chain) {
    try {
      const raw = await call(route, review);
      return toVerdict(raw, params.window.from);
    } catch (e) {
      lastError = e;
      if (e instanceof QuotaExhaustedError) quotaCount++;
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  if (quotaCount === chain.length) throw new QuotaExhaustedError(`Gemini hết lượt ở mọi route QC cho cửa sổ này. (${detail})`);
  throw lastError instanceof Error ? lastError : new Error(detail);
}
