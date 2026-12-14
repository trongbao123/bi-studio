// QC chấm bản proxy theo cửa sổ qua Gemini CLI bằng tài khoản Google đã cấu hình.
import { QC_CRITERIA, REQUIRED_EDITORIAL_SCORES, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import { loadSecrets } from "@/lib/secrets";
import { CliProvider, extractJson, geminiCliConfigured } from "./cli";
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

type GeminiCliReview = (route: Route, input: VideoReviewInput) => Promise<unknown>;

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
    "Bắt buộc chấm visualMatch, pacing và retentionRisk trên từng đoạn. Khi thiếu hình hoặc tiếng để đánh giá, báo không thể chấm đoạn này.",
    "Tiêu chí khác không áp dụng được cho đoạn này (ví dụ characterConsistency khi đoạn chỉ có bản đồ/tư liệu, không có nhân vật) → trả null cho tiêu chí đó, KHÔNG chấm đại một số.",
    "Liệt kê lỗi cụ thể (issues) nếu có; mốc thời gian TÍNH TỪ GIÂY 0 CỦA ĐOẠN NÀY (không phải mốc trong video gốc).",
    "Xem các điểm nối hình và nghe hết đoạn. Kiểm tra cảnh hoặc câu thoại bị lặp, chuyển cảnh giật/ngắt hành động, chuyển động đứng rồi nhảy, tiếng/phụ đề lệch hình, đoạn mở đầu kéo dài hoặc nhịp dựng làm mất mạch kể.",
    "Với lỗi ảnh hưởng trải nghiệm, ghi severity major, at và until chính xác, mô tả hình/tiếng quan sát được và đề xuất thao tác dựng cụ thể. Phân biệt cảnh tĩnh có chủ ý với lỗi khựng. Khi nhận ra cảnh lặp hãy nêu cả mốc gốc và mốc lặp.",
    "Với lỗi visualMatch thực sự cần đổi tông màu, có thể ghi suggestion đúng cú pháp grade: <tông> với một trong sepia_warm, sepia_cold, night, fire, neutral. Chỉ dùng khi mốc lỗi nằm trong một cảnh và tông được đề xuất xử lý trực tiếp lỗi đã nêu.",
    'Trả lời CHỈ một object JSON, đúng khuôn: {"scores": {<mỗi tiêu chí trên>: number|null}, "issues": [{"at": number, "until": number, "criterion": string, "severity": "major"|"minor", "note": string, "suggestion": string}]}',
  ].join("\n");
}

const SCORE_MIN = 0;
const SCORE_MAX = 100;

const CRITERIA_SET = new Set<string>(QC_CRITERIA);

/** Triggers the fallback reviewer when a window report cannot support a release decision. */
export class QcShapeError extends Error {}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function scoreOf(scores: Record<string, unknown>, criterion: QcCriterion): number | null {
  const value = scores[criterion];
  if (value == null && !REQUIRED_EDITORIAL_SCORES.some(required => required === criterion)) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < SCORE_MIN || value > SCORE_MAX) {
    throw new QcShapeError(`Thiếu điểm hợp lệ cho tiêu chí QC ${criterion}.`);
  }
  return value;
}

/** Sai mốc/lỗi thiếu hướng sửa làm hỏng biên bản của cả đoạn, tránh bỏ lọt lỗi khi tính coverage. */
function issueOf(raw: unknown, window: QcWindow): QcIssue {
  if (!isPlainObject(raw)) throw new QcShapeError("Lỗi QC phải là một object.");
  const { at, until, criterion, severity, note, suggestion } = raw;
  if (typeof criterion !== "string" || !CRITERIA_SET.has(criterion) || (severity !== "major" && severity !== "minor")) {
    throw new QcShapeError("Lỗi QC thiếu tiêu chí hoặc mức độ hợp lệ.");
  }
  if (typeof at !== "number" || typeof until !== "number" || !Number.isFinite(at) || !Number.isFinite(until)
      || at < 0 || until <= at || until > window.to - window.from) {
    throw new QcShapeError("Lỗi QC thiếu khoảng thời gian hợp lệ trong đoạn được giao.");
  }
  if (typeof note !== "string" || !note.trim() || typeof suggestion !== "string" || !suggestion.trim()) {
    throw new QcShapeError("Lỗi QC thiếu mô tả quan sát hoặc thao tác sửa.");
  }
  return { at: at + window.from, until: until + window.from, criterion: criterion as QcCriterion, severity, note: note.trim(), suggestion: suggestion.trim() };
}

function toVerdict(raw: unknown, window: QcWindow): QcWindowVerdict {
  if (!isPlainObject(raw) || !isPlainObject(raw.scores) || !Array.isArray(raw.issues)) {
    throw new QcShapeError("Biên bản QC phải có bảng điểm và danh sách lỗi.");
  }
  const rawScores = raw.scores;
  const scores = Object.fromEntries(QC_CRITERIA.map(criterion => [criterion, scoreOf(rawScores, criterion)])) as QcWindowVerdict["scores"];
  return { scores, issues: raw.issues.map(issue => issueOf(issue, window)) };
}

/**
 * Gemini CLI (gói Google AI Pro): đọc file video qua tham chiếu `@<path>` (xem `attachFileReference` ở `cli.ts`).
 * @deprecated Video QC chỉ chạy local (Qwen3-VL-2B + Whisper CPU/Kaggle) — không nối vào production; `qc-local-only.test.ts` khoá.
 */
export async function defaultGeminiCli(route: Route, review: VideoReviewInput): Promise<unknown> {
  await loadSecrets();
  if (!geminiCliConfigured()) throw new RouteUnavailableError("Cần Antigravity đã đăng nhập hoặc Gemini CLI với OAuth hợp lệ trên runner.");
  const cred = process.env.GEMINI_OAUTH_CREDS ?? "";
  const provider = new CliProvider("gemini", cred, route.model);
  const text = await provider.generateText({ system: REVIEW_SYSTEM, prompt: buildReviewPrompt(review.context, review.window), tier: "quality" }, [review.proxy]);
  return extractJson(text);
}

/**
 * Chấm bằng các route Gemini CLI theo thứ tự cấu hình; cấu hình API cũ không được gọi.
 * @deprecated Video QC chỉ chạy local — không nối vào production; `qc-local-only.test.ts` khoá.
 */
export async function reviewVideoWindow(params: ReviewVideoWindowParams, reviewWithCli: GeminiCliReview = defaultGeminiCli): Promise<QcWindowVerdict> {
  const review: VideoReviewInput = { proxy: params.proxy, window: params.window, context: params.context };
  const routes = params.routes.filter((route) => route.provider === "gemini-cli");
  if (!routes.length) throw new RouteUnavailableError("Vai QC cần route Gemini CLI để xem video.");
  let attempted = 0;
  let quotaCount = 0;
  let lastError: unknown;
  for (const route of routes) {
    try {
      const raw = await reviewWithCli(route, review);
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
