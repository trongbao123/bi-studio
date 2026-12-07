/**
 * Chấm điểm QC có trọng số (§8.2 spec đoàn phim AI) + bảng quyết định đăng (§8.4). `scoreVideo`/`decide` là hàm
 * thuần (không I/O) — ngưỡng QC đọc từ `app_settings["qc_thresholds"]` qua `loadQcThresholds` riêng, theo đúng
 * cách `overrides.ts` đọc `crew_overrides`, để caller tự truyền ngưỡng vào `decide` khi cần.
 *
 * Chính sách đăng chỉ áp dụng sau khi bản dựng qua kiểm tra kỹ thuật và QC AI.
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { QC_CRITERIA, type QcCriterion, type QcWindowVerdict } from "./qc-types";

/** QC máy (`pipeline/qc-machine.ts`) chỉ cần đúng 2 trường để tính điểm — khai lại cấu trúc để không kéo code pipeline vào `src`. */
type MachineQcResult = { pass: boolean; technicalScore: number };

/** Trọng số 8 tiêu chí QC, tổng 100 (xem `global-constraints.md`) — dùng để gộp điểm từng cửa sổ thành điểm tổng. */
export const QC_WEIGHTS: Record<QcCriterion, number> = {
  visualMatch: 20,
  pacing: 20,
  characterConsistency: 15,
  voice: 15,
  musicSfx: 10,
  retentionRisk: 10,
  subtitles: 5,
  technical: 5,
};

/** Ngưỡng điểm tổng để xếp hạng video (§8.2): `pass` đạt, `light` sửa nhẹ, `revise` vào vòng sửa, dưới `revise` là `reject`. */
export type QcThresholds = { pass: number; light: number; revise: number };

export const DEFAULT_QC_THRESHOLDS: QcThresholds = { pass: 90, light: 80, revise: 60 };

export const QC_THRESHOLDS_KEY = "qc_thresholds";

/** Chính sách đăng theo kênh (`app_settings["publish_policy"]`, loader thêm ở Task 12) — Task 10 chỉ cần khai kiểu để `decide` dùng. */
export const PUBLISH_POLICIES = ["auto", "approve", "hybrid"] as const;

export type PublishPolicy = (typeof PUBLISH_POLICIES)[number];

/** Kết quả chấm điểm một video: điểm tổng (`null` khi không có cửa sổ AI nào chấm được), điểm từng tiêu chí, tỉ lệ cửa sổ đã được QC AI xem. */
export type QcScoreResult = { score: number | null; byCriterion: Record<QcCriterion, number | null>; aiCoverage: number };

const QC_THRESHOLDS_CACHE_MS = 60_000;
let thresholdsCache: { at: number; value: QcThresholds } | null = null;

/**
 * Đọc ngưỡng QC đã lưu trên web, nhớ 60 giây — thiếu DB hoặc chưa cài đặt (đọc thành công nhưng không có dòng)
 * thì dùng `DEFAULT_QC_THRESHOLDS` và VẪN cache (không cần đọc lại mỗi lần). Đọc DB lỗi (mất kết nối…) thì KHÔNG
 * cache mặc định — trả cache cũ nếu có, để lần gọi sau thử đọc lại thật, tránh mặc định "dính" lại sau khi DB hồi phục.
 */
export async function loadQcThresholds(fresh = false): Promise<QcThresholds> {
  if (!fresh && thresholdsCache && Date.now() - thresholdsCache.at < QC_THRESHOLDS_CACHE_MS) return thresholdsCache.value;
  if (!process.env.DB_URL && !process.env.DATABASE_URL) return DEFAULT_QC_THRESHOLDS;
  let rows: { value: unknown }[];
  try {
    rows = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, QC_THRESHOLDS_KEY));
  } catch {
    return thresholdsCache?.value ?? DEFAULT_QC_THRESHOLDS;
  }
  const thresholds = normalizeQcThresholds(rows[0]?.value);
  thresholdsCache = { at: Date.now(), value: thresholds };
  return thresholds;
}

/**
 * Dữ liệu đã lưu sai hình dạng/thiếu trường → rơi về `DEFAULT_QC_THRESHOLDS` cho trường đó. Ngưỡng chỉ hợp lệ khi
 * `pass > light > revise` (băng điểm không rỗng/không đảo) — sai thứ tự thì cảnh báo và dùng nguyên bộ mặc định
 * (không vá từng trường, vì lỗi thứ tự thường do nhập sai cả bộ trên web).
 */
export function normalizeQcThresholds(raw: unknown): QcThresholds {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const pick = (key: keyof QcThresholds) => (typeof src[key] === "number" ? (src[key] as number) : DEFAULT_QC_THRESHOLDS[key]);
  const candidate = { pass: pick("pass"), light: pick("light"), revise: pick("revise") };
  if (candidate.pass > candidate.light && candidate.light > candidate.revise) return candidate;
  console.warn(`qc_thresholds không hợp lệ (cần pass > light > revise): ${JSON.stringify(candidate)} — dùng mặc định ${JSON.stringify(DEFAULT_QC_THRESHOLDS)}`);
  return DEFAULT_QC_THRESHOLDS;
}

/** Trung bình điểm một tiêu chí qua các cửa sổ đã có verdict (bỏ cửa sổ `skipped` và điểm `null` — tiêu chí không áp dụng ở cửa sổ đó). */
function averageCriterionScore(verdicts: QcWindowVerdict[], criterion: QcCriterion): number | null {
  const scored = verdicts.map((verdict) => verdict.scores[criterion]).filter((value): value is number => value !== null);
  if (scored.length === 0) return null;
  return scored.reduce((sum, value) => sum + value, 0) / scored.length;
}

/** Điểm từng tiêu chí: `technical` lấy trực tiếp từ QC máy (luôn có), còn lại trung bình các cửa sổ AI đã chấm. */
function scoreByCriterion(verdicts: QcWindowVerdict[], machine: MachineQcResult): Record<QcCriterion, number | null> {
  const byCriterion = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) {
    byCriterion[criterion] = criterion === "technical" ? machine.technicalScore : averageCriterionScore(verdicts, criterion);
  }
  return byCriterion;
}

/** Điểm tổng = trung bình có trọng số các tiêu chí có điểm; trọng số của tiêu chí `null` (không áp dụng) chia lại theo tỉ lệ cho phần còn lại, tổng vẫn 100. */
function weightedTotal(byCriterion: Record<QcCriterion, number | null>): number | null {
  const applicable = QC_CRITERIA.filter((criterion) => byCriterion[criterion] !== null);
  if (applicable.length === 0) return null;
  const totalWeight = applicable.reduce((sum, criterion) => sum + QC_WEIGHTS[criterion], 0);
  return applicable.reduce((sum, criterion) => sum + (QC_WEIGHTS[criterion] / totalWeight) * (byCriterion[criterion] as number), 0);
}

/** Tỉ lệ cửa sổ đã được QC AI xem (không `skipped`) trên tổng số cửa sổ — 0 khi không có cửa sổ nào (video rỗng). */
function aiCoverageOf(windows: (QcWindowVerdict | "skipped")[]): number {
  if (windows.length === 0) return 0;
  return windows.filter((window) => window !== "skipped").length / windows.length;
}

/**
 * Chấm điểm một video: gộp verdict QC AI theo cửa sổ (bỏ cửa sổ bị skip vì hết quota Gemini) với kết quả QC máy.
 * Không có cửa sổ nào có verdict (toàn bộ bị skip, hoặc video không có cửa sổ) → `score` là `null` — điểm
 * `technical` một mình (QC máy) không được coi là đã chấm xong video, để `decide` biết cần chờ duyệt/publish
 * theo đúng chính sách khi chưa ai (AI) xem video, thay vì lỡ dùng điểm kỹ thuật làm điểm tổng.
 */
export function scoreVideo(windows: (QcWindowVerdict | "skipped")[], machine: MachineQcResult): QcScoreResult {
  const verdicts = windows.filter((window): window is QcWindowVerdict => window !== "skipped");
  const byCriterion = scoreByCriterion(verdicts, machine);
  const score = verdicts.length === 0 ? null : weightedTotal(byCriterion);
  return { score, byCriterion, aiCoverage: aiCoverageOf(windows) };
}

/** Quyết định cuối cho một video đã QC (§8.4): kết quả có thể tự đăng, vào hàng chờ duyệt, sửa nhẹ, vào vòng sửa, giữ lại chờ chủ kênh, hoặc bị loại. */
export type QcDecision = "publish" | "approval" | "light_fix" | "revise" | "held" | "reject";

/** Vòng sửa tối đa (§8.3) — hết vòng mà chưa đạt ngưỡng `revise` thì giữ lại (`held`) thay vì tiếp tục sửa. */
export const MAX_REVISION_ROUNDS = 2;

const FULL_AI_COVERAGE = 1;

/** Đầu vào cho `decide`: điểm tổng (từ `scoreVideo`), tỉ lệ cửa sổ đã được QC AI xem, QC máy có đạt không, số vòng sửa đã chạy, chính sách đăng của kênh. */
export type QcDecisionInput = {
  score: number | null;
  aiCoverage: number;
  machinePass: boolean;
  hasMajorIssue?: boolean;
  editorialStatus?: "passed" | "repair" | "review";
  /**
   * QC AI không soát đủ vì hạ tầng (hết quota, chưa đăng nhập, mất kết nối…) — KHÔNG phải vì nội dung bản dựng.
   * Người gọi chỉ đặt `true` khi mọi cửa sổ thiếu đều do hạ tầng và không có ghi chú "cần xem lại" nào khác.
   */
  aiUnavailable?: boolean;
  round: number;
  policy: PublishPolicy;
  thresholds?: QcThresholds;
};

/**
 * QC máy đạt, không lỗi nghiêm trọng, nhưng QC AI không chấm đủ vì hạ tầng → vào Chờ duyệt cho chủ kênh xem
 * (roster `qc.fallback`), KHÔNG tự đăng và KHÔNG giữ vô hạn. Phần cửa sổ đã chấm (nếu có) vẫn phải đạt `pass`:
 * điểm thấp là lỗi nội dung thật, đi tiếp theo đường sửa/giữ như thường.
 */
function isInfrastructureUnreviewed(qc: QcDecisionInput, thresholds: QcThresholds): boolean {
  if (!qc.aiUnavailable) return false;
  return qc.score === null || (Number.isFinite(qc.score) && qc.score >= thresholds.pass);
}

/** Chỉ bản dựng đã được xem đủ và đạt chuẩn mới chuyển sang bước xuất bản. */
export function decide(qc: QcDecisionInput): QcDecision {
  const thresholds = qc.thresholds ?? DEFAULT_QC_THRESHOLDS;
  const repair = qc.round >= MAX_REVISION_ROUNDS ? "held" : "revise";
  if (!qc.machinePass || qc.hasMajorIssue || qc.editorialStatus === "repair") return repair;
  if (isInfrastructureUnreviewed(qc, thresholds)) return "approval";
  if (qc.editorialStatus === "review") return "held";
  if (qc.aiCoverage !== FULL_AI_COVERAGE || qc.score === null || !Number.isFinite(qc.score)) return "held";
  if (qc.score >= thresholds.pass) return qc.policy === "approve" ? "approval" : "publish";
  if (qc.score >= thresholds.light && qc.round === 0) return "light_fix";
  return repair;
}
