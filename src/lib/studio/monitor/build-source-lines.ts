import type { CliStatus } from "@/lib/ai/cli-status";
import type { ProviderId } from "@/lib/ai/routing";
import { clockVn, vnDayIndex } from "@/lib/home-schedule";
import { MONITOR_DAY_FORMAT } from "./constants/monitor.constant";
import { type LimitRow, quotaBalance } from "@/lib/limits";

/** Một nguồn AI trên một dòng. */
export interface SourceLine {
  /** Khoá. */
  id: string;
  /** Tên. */
  name: string;
  /** Dùng được hay không. */
  isUsable: boolean;
  /** Tình trạng ngắn. */
  state: string;
  /** Khi nào có lại, hoặc Studio xử lý thế nào. */
  hint: string;
}

/** Đầu vào dựng dòng nguồn. */
export interface SourceInput {
  /** Hạn mức đã đọc. */
  limits: LimitRow[];
  /** Kết quả gọi thử các gói. */
  cli: CliStatus;
  /** Bây giờ. */
  now: Date;
}

interface SourceDefinition {
  id: string;
  name: string;
  cliId?: ProviderId;
}

const FULL_PERCENT = 100;

const SWITCH_HINT = "Studio tự dùng AI kế tiếp.";

const SOURCES: readonly SourceDefinition[] = [
  { id: "chatgpt-plan", name: "ChatGPT, gói Plus", cliId: "codex-cli" },
  { id: "gemini-plan", name: "Gemini, gói Google", cliId: "gemini-cli" },
  { id: "claude-plan", name: "Claude, gói Pro", cliId: "claude-cli" },
  { id: "gemini-free", name: "Gemini miễn phí" },
  { id: "voice", name: "Giọng đọc Gemini" },
  { id: "youtube", name: "Đăng YouTube" },
  { id: "kaggle", name: "GPU Kaggle" },
];

const YOUTUBE_UNIT = /unit$/;

const QUOTA_ERROR = /hết lượt|quota|limit/i;

function resetText({ resetsAt, now }: { resetsAt: string | null; now: Date }): string {
  if (!resetsAt) {
    return "";
  }

  const at = new Date(resetsAt);
  const dayGap = vnDayIndex(at) - vnDayIndex(now);
  const near = dayGap === 0 ? "hôm nay" : "mai";
  const day = dayGap <= 1 ? near : MONITOR_DAY_FORMAT.format(at);

  const clock = clockVn(at);

  return `Làm mới khoảng ${clock} ${day}.`;
}

function toLine({ definition, limits, cli, now }: SourceInput & { definition: SourceDefinition }): SourceLine {
  const { id, name, cliId } = definition;
  const row = limits.find((limit) => limit.id === id);
  const tightest = row?.windows.toSorted((left, right) => (right.percent ?? 0) - (left.percent ?? 0)).at(0);
  const resetsAt = tightest?.resetsAt ?? null;
  const reset = resetText({ resetsAt, now });
  const trial = cliId ? cli[cliId] : undefined;
  const isSpent = (tightest?.percent ?? 0) >= FULL_PERCENT || QUOTA_ERROR.test(trial?.error ?? "");
  if (isSpent) {
    const hint = reset || "Chưa biết khi nào có lại.";

    return { id, name, isUsable: false, state: "Hết lượt", hint: `${hint} ${SWITCH_HINT}` };
  }

  if (trial?.ok === false) {
    return { id, name, isUsable: false, state: "Không gọi được", hint: `Lần thử gần nhất bị lỗi. ${SWITCH_HINT}` };
  }

  const balance = row ? quotaBalance(row.source, tightest) : null;
  const isKnown = balance !== null || trial?.ok === true;
  const isPercentOnly = balance !== null && tightest?.total == null;
  const state = balance !== null && !isPercentOnly ? balance.replace(YOUTUBE_UNIT, "điểm") : "Dùng được";
  const used = isPercentOnly ? `${balance}.` : "";
  const hint = [used, reset].filter(Boolean).join(" ") || "Không có số còn lại.";

  return isKnown ? { id, name, isUsable: true, state, hint } : { id, name, isUsable: true, state: "Chưa đo", hint: "Chưa có số đo gần đây." };
}

/**
 * @param input - hạn mức, kết quả gọi thử và bây giờ
 * @returns mỗi nguồn một dòng, theo thứ tự hay dùng
 */
export function buildSourceLines(input: SourceInput): SourceLine[] {
  return SOURCES.map((definition) => toLine({ ...input, definition }));
}
