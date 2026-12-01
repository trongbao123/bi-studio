/**
 * Chấm điểm QC có trọng số (§8.2 spec đoàn phim AI) + bảng quyết định đăng (§8.4). `scoreVideo`/`decide` là hàm
 * thuần (không I/O) — ngưỡng QC đọc từ `app_settings["qc_thresholds"]` qua `loadQcThresholds` riêng, theo đúng
 * cách `overrides.ts` đọc `crew_overrides`, để caller tự truyền ngưỡng vào `decide` khi cần.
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
export type PublishPolicy = "auto" | "approve" | "hybrid";

/** Kết quả chấm điểm một video: điểm tổng (`null` khi không có cửa sổ AI nào chấm được), điểm từng tiêu chí, tỉ lệ cửa sổ đã được QC AI xem. */
export type QcScoreResult = { score: number | null; byCriterion: Record<QcCriterion, number | null>; aiCoverage: number };

const QC_THRESHOLDS_CACHE_MS = 60_000;
let thresholdsCache: { at: number; value: QcThresholds } | null = null;

/** Đọc ngưỡng QC đã lưu trên web, nhớ 60 giây — thiếu DB hoặc chưa cài đặt thì dùng `DEFAULT_QC_THRESHOLDS`. */
export async function loadQcThresholds(fresh = false): Promise<QcThresholds> {
  if (!fresh && thresholdsCache && Date.now() - thresholdsCache.at < QC_THRESHOLDS_CACHE_MS) return thresholdsCache.value;
  let thresholds = DEFAULT_QC_THRESHOLDS;
  if (process.env.DATABASE_URL) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, QC_THRESHOLDS_KEY)).catch(() => []);
    thresholds = normalizeQcThresholds(row?.value);
  }
  thresholdsCache = { at: Date.now(), value: thresholds };
  return thresholds;
}

/** Dữ liệu đã lưu sai hình dạng hoặc thiếu trường → rơi về `DEFAULT_QC_THRESHOLDS` cho trường đó. */
export function normalizeQcThresholds(raw: unknown): QcThresholds {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const pick = (key: keyof QcThresholds) => (typeof src[key] === "number" ? (src[key] as number) : DEFAULT_QC_THRESHOLDS[key]);
  return { pass: pick("pass"), light: pick("light"), revise: pick("revise") };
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

/** Chấm điểm một video: gộp verdict QC AI theo cửa sổ (bỏ cửa sổ bị skip vì hết quota Gemini) với kết quả QC máy. */
export function scoreVideo(windows: (QcWindowVerdict | "skipped")[], machine: MachineQcResult): QcScoreResult {
  const verdicts = windows.filter((window): window is QcWindowVerdict => window !== "skipped");
  const byCriterion = scoreByCriterion(verdicts, machine);
  return { score: weightedTotal(byCriterion), byCriterion, aiCoverage: aiCoverageOf(windows) };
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
  round: number;
  policy: PublishPolicy;
  thresholds?: QcThresholds;
};

/** Hết vòng sửa tối đa thì giữ lại thay vì sửa tiếp (§8.3 bước 4). */
function pastMaxRevisionRounds(round: number): boolean {
  return round >= MAX_REVISION_ROUNDS;
}

/** Điểm đạt ngưỡng `pass`: `auto`/`hybrid` tự đăng ngay, `approve` luôn qua hàng chờ duyệt dù điểm cao. */
function decideAtPassThreshold(policy: PublishPolicy): QcDecision {
  return policy === "approve" ? "approval" : "publish";
}

/** Điểm ở dải sửa nhẹ (`light`–`pass`): vòng đầu luôn `light_fix` (tự sửa lỗi major một lượt); sau đó `auto` tự đăng, còn lại chờ duyệt. */
function decideAtLightThreshold(policy: PublishPolicy, round: number): QcDecision {
  if (round < 1) return "light_fix";
  return policy === "auto" ? "publish" : "approval";
}

/**
 * Quyết định đăng cho một video đã QC (§8.4): QC máy trượt luôn vào vòng sửa/giữ lại bất kể điểm AI; chưa ai xem
 * đủ (QC AI bị skip hoặc coverage chưa đầy) luôn chờ duyệt, không tự đăng; còn lại theo bảng ngưỡng × chính sách.
 */
export function decide(qc: QcDecisionInput): QcDecision {
  const thresholds = qc.thresholds ?? DEFAULT_QC_THRESHOLDS;
  if (!qc.machinePass) return pastMaxRevisionRounds(qc.round) ? "held" : "revise";
  if (qc.score === null || qc.aiCoverage < FULL_AI_COVERAGE) return "approval";
  if (qc.score >= thresholds.pass) return decideAtPassThreshold(qc.policy);
  if (qc.score >= thresholds.light) return decideAtLightThreshold(qc.policy, qc.round);
  if (qc.score >= thresholds.revise) return pastMaxRevisionRounds(qc.round) ? "held" : "revise";
  return "reject";
}
