/**
 * Chấm điểm QC có trọng số (§8.2 spec đoàn phim AI) + bảng quyết định đăng (§8.4). `scoreVideo`/`decide` là hàm
 * thuần (không I/O) — ngưỡng QC đọc từ `app_settings["qc_thresholds"]` qua `loadQcThresholds` riêng, theo đúng
 * cách `overrides.ts` đọc `crew_overrides`, để caller tự truyền ngưỡng vào `decide` khi cần.
 *
 * Chính sách `auto` = hành vi tự đăng hiện có (`pipeline/youtube.ts` `autoPublishEligible`), nghĩa là KHÔNG có
 * hàng chờ duyệt: điểm chưa chấm xong (score null/coverage chưa đầy) vẫn tự đăng, giống hệ thống cũ. `hybrid` và
 * `approve` thì luôn chờ duyệt khi chưa ai (AI) xem đủ. Băng điểm tự nó (≥pass/sửa nhẹ/vòng sửa/reject) giống
 * nhau giữa 3 chính sách, chỉ khác bước cuối (publish hay approval) khi đạt ngưỡng.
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

/**
 * Điểm ở dải sửa nhẹ (`light`–`pass`): vòng đầu luôn `light_fix` (tự sửa lỗi major một lượt — vòng này TÍNH vào
 * số vòng sửa, Task 11 tăng `round` sau `light_fix` giống sau `revise`); từ vòng sau, `auto` tự đăng (không có
 * hàng chờ duyệt), còn `hybrid`/`approve` chờ duyệt.
 */
function decideAtLightThreshold(policy: PublishPolicy, round: number): QcDecision {
  if (round < 1) return "light_fix";
  return policy === "auto" ? "publish" : "approval";
}

/**
 * Chưa ai (QC AI) xem video — bị skip hết hoặc coverage chưa đầy: `auto` vẫn tự đăng như hành vi hiện tại (chính
 * sách `auto` không có hàng chờ duyệt, §8.4 chỉ ghi "chờ duyệt" cho `hybrid`); `hybrid`/`approve` chờ duyệt, không
 * tự đăng khi chưa ai xem.
 */
function decideNotFullyReviewed(policy: PublishPolicy): QcDecision {
  return policy === "auto" ? "publish" : "approval";
}

/**
 * Quyết định đăng cho một video đã QC (§8.4): QC máy trượt luôn vào vòng sửa/giữ lại bất kể điểm AI (policy
 * không ảnh hưởng nhánh này); chưa ai xem đủ hoặc QC máy qua nhưng QC AI đạt ngưỡng/sửa nhẹ/vòng sửa/loại theo
 * bảng ngưỡng × chính sách (`decideNotFullyReviewed`, `decideAtPassThreshold`, `decideAtLightThreshold`).
 * `reject` là trạng thái cuối cho vòng hiện tại — Task 11/12 ánh xạ nó thành trạng thái dừng + cảnh báo.
 */
export function decide(qc: QcDecisionInput): QcDecision {
  const thresholds = qc.thresholds ?? DEFAULT_QC_THRESHOLDS;
  if (!qc.machinePass) return pastMaxRevisionRounds(qc.round) ? "held" : "revise";
  if (qc.score === null || qc.aiCoverage < FULL_AI_COVERAGE) return decideNotFullyReviewed(qc.policy);
  if (qc.score >= thresholds.pass) return decideAtPassThreshold(qc.policy);
  if (qc.score >= thresholds.light) return decideAtLightThreshold(qc.policy, qc.round);
  if (qc.score >= thresholds.revise) return pastMaxRevisionRounds(qc.round) ? "held" : "revise";
  return "reject";
}
