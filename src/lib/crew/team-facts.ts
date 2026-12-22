/** Phần thuần để dựng sự thật từng vai cho lưới Đội AI: ngưỡng điểm theo code và nguồn hết lượt. */
import type { PlanLimits, PlanSnapshot } from "@/lib/ai/plan-limits";
import type { ProviderId } from "@/lib/ai/routing";
import { CRITIC_PASS_SCORE } from "@/lib/story/editor";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { DEFAULT_QC_THRESHOLDS } from "./qc-score";
import type { CrewRoleId } from "./roster";

/** Ngưỡng đạt của một vai. */
export type RoleThreshold = {
  /** Điểm tối thiểu để tính là đạt (ngưỡng thấp nhất khi vai chấm nhiều kênh). */
  value: number;
  /** Mô tả ngưỡng cho hồ sơ vai. */
  note: string;
};

/** Ngưỡng đạt theo vai: hằng số code chấm điểm, riêng QC theo cài đặt. */
const THRESHOLDS: Partial<Record<CrewRoleId, (settings: ThresholdSettings) => RoleThreshold>> = {
  critic: () => ({ value: Math.min(CRITIC_PASS_SCORE, LIFE_DOCTOR_PASS_SCORE), note: `Chuyện đời ${LIFE_DOCTOR_PASS_SCORE} · Lịch sử ${CRITIC_PASS_SCORE}` }),
  qc: (settings) => {
    const pass = settings.qcPass ?? DEFAULT_QC_THRESHOLDS.pass;

    return { value: pass, note: `QC video ${pass}` };
  },
};

/** Ngưỡng đọc từ cài đặt (nếu có). */
export type ThresholdSettings = {
  /** Điểm QC tối thiểu để đạt (từ `loadQcThresholds`). */
  qcPass?: number;
};

/** Nhà cung cấp → gói đo được trong `PlanLimits`. */
const PLAN_KEY_OF_PROVIDER: Partial<Record<ProviderId, keyof PlanLimits>> = { "codex-cli": "codex", "claude-cli": "claude" };

/** Phần trăm đã dùng coi là hết lượt. */
const FULL_PERCENT = 100;

/**
 * Ngưỡng đạt đúng như code đang dùng: Life Doctor, Critic lịch sử, QC video.
 * @param id - id vai
 * @param settings - ngưỡng đọc từ cài đặt
 * @returns ngưỡng của vai, hoặc null khi vai không chấm điểm
 */
export function roleThreshold(id: CrewRoleId, settings: ThresholdSettings = {}): RoleThreshold | null {
  const build = THRESHOLDS[id];

  return build ? build(settings) : null;
}

/**
 * Snapshot gói của một nhà cung cấp.
 * @param provider - nhà cung cấp trong chuỗi AI
 * @param plan - snapshot các gói
 * @returns snapshot, hoặc undefined khi nhà cung cấp không có gói đo được
 */
function snapshotOf(provider: ProviderId, plan: PlanLimits): PlanSnapshot | undefined {
  const key = PLAN_KEY_OF_PROVIDER[provider];

  return key === undefined ? undefined : plan[key];
}

/**
 * Nguồn đang hết lượt: có cửa sổ giới hạn đã đầy mà chưa tới giờ mở lại.
 * @param provider - nhà cung cấp chính của vai
 * @param plan - snapshot các gói
 * @param now - mốc "bây giờ"
 * @returns true khi hết lượt
 */
export function isProviderLimited(provider: ProviderId, plan: PlanLimits, now: Date): boolean {
  const snapshot = snapshotOf(provider, plan);
  if (!snapshot) return false;

  return snapshot.windows.some((window) => window.percent >= FULL_PERCENT && window.resetsAt !== null && new Date(window.resetsAt).getTime() > now.getTime());
}
