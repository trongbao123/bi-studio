// QC chấm bản proxy theo cửa sổ qua Gemini CLI bằng tài khoản Google đã cấu hình.
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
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
    "Tiêu chí không áp dụng được cho đoạn này (ví dụ characterConsistency khi đoạn chỉ có bản đồ/tư liệu, không có nhân vật) → trả null cho tiêu chí đó, KHÔNG chấm đại một số.",
    "Liệt kê lỗi cụ thể (issues) nếu có; mốc thời gian TÍNH TỪ GIÂY 0 CỦA ĐOẠN NÀY (không phải mốc trong video gốc).",
    "Xem các điểm nối hình và nghe hết đoạn. Kiểm tra cảnh hoặc câu thoại bị lặp, chuyển cảnh giật/ngắt hành động, chuyển động đứng rồi nhảy, tiếng/phụ đề lệch hình, đoạn mở đầu kéo dài hoặc nhịp dựng làm mất mạch kể.",
    "Với lỗi ảnh hưởng trải nghiệm, ghi severity major, at và until chính xác, mô tả hình/tiếng quan sát được và đề xuất thao tác dựng cụ thể. Phân biệt cảnh tĩnh có chủ ý với lỗi khựng. Khi nhận ra cảnh lặp hãy nêu cả mốc gốc và mốc lặp.",
    "Với lỗi visualMatch thực sự cần đổi tông màu, có thể ghi suggestion đúng cú pháp grade: <tông> với một trong sepia_warm, sepia_cold, night, fire, neutral. Chỉ dùng khi mốc lỗi nằm trong một cảnh và tông được đề xuất xử lý trực tiếp lỗi đã nêu.",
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

/** Gemini CLI (gói Google AI Pro): đọc file video qua tham chiếu `@<path>` (xem `attachFileReference` ở `cli.ts`). */
export async function defaultGeminiCli(route: Route, review: VideoReviewInput): Promise<unknown> {
  await loadSecrets();
  if (!geminiCliConfigured()) throw new RouteUnavailableError("Cần Antigravity đã đăng nhập hoặc Gemini CLI với OAuth hợp lệ trên runner.");
  const cred = process.env.GEMINI_OAUTH_CREDS ?? "";
  const provider = new CliProvider("gemini", cred, route.model);
  const text = await provider.generateText({ system: REVIEW_SYSTEM, prompt: buildReviewPrompt(review.context, review.window), tier: "quality" }, [review.proxy]);
  return extractJson(text);
}

/** Chấm bằng các route Gemini CLI theo thứ tự cấu hình; cấu hình API cũ không được gọi. */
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
