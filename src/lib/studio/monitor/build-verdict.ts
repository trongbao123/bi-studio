import { JOB_PREVIEW_LIMIT } from "./constants/monitor.constant";
import { MonitorStage } from "./enums/MonitorStage.enum";
import { NeedKind } from "./enums/NeedKind.enum";
import { ScheduleState } from "./enums/ScheduleState.enum";
import { VerdictTone } from "./enums/VerdictTone.enum";
import type { BrowserPanel, MonitorFault, MonitorJob, Verdict } from "./monitor.types";

/** Đầu vào câu kết luận. */
export interface VerdictInput {
  /** Đang tạm dừng AI. */
  isPaused: boolean;
  /** Mục hỏng thật. */
  faults: MonitorFault[];
  /** Mọi video đang làm. */
  jobs: MonitorJob[];
  /** Chrome và hàng việc. */
  browser: BrowserPanel;
}

const NOTHING_TO_DO = "Bạn không cần làm gì.";

const NEED_HEADLINES: Record<NeedKind, string> = {
  [NeedKind.Chrome]: "Cần bạn mở Chrome trên máy tính.",
  [NeedKind.ChatLimit]: "ChatGPT đã hết lượt vẽ.",
  [NeedKind.ImageFailing]: "Cần bạn xem một ảnh vẽ mãi không được.",
};

const NEED_DETAILS: Record<NeedKind, string> = {
  [NeedKind.Chrome]: "Mở Chrome đã đăng nhập chatgpt.com là máy tự làm tiếp.",
  [NeedKind.ChatLimit]: "Đổi AI vẽ, hoặc chờ ChatGPT mở lại lượt rồi máy tự vẽ tiếp.",
  [NeedKind.ImageFailing]: "Đổi AI vẽ, hoặc mở video xem ảnh bị lỗi.",
};

function blockedWork({ chapterNumber, classification }: MonitorJob): string {
  const { done, total, stage } = classification;
  if (stage !== MonitorStage.Art) {
    return `tiêu đề của Ch.${chapterNumber}`;
  }

  if (total === null) {
    return `ảnh của Ch.${chapterNumber}`;
  }

  const remaining = total - (done ?? 0);

  return `${remaining} ảnh của Ch.${chapterNumber}`;
}

function waitingOnChrome({ jobs, browser }: VerdictInput): string[] {
  const blocked = jobs.filter((job) => job.classification.need === NeedKind.Chrome);
  const parts = blocked.map(blockedWork);
  const hasBlockedWrites = !browser.isPresent && browser.pendingWrites > 0;
  if (hasBlockedWrites) {
    return [...parts, `${browser.pendingWrites} chương chờ viết`];
  }

  return parts;
}

function needVerdict(situation: VerdictInput): Verdict | null {
  const base = { tone: VerdictTone.You, isPaused: false };
  const waiting = waitingOnChrome(situation);
  if (waiting.length > 0) {
    const detail = `${waiting.join(", ")} đang đứng chờ. ${NEED_DETAILS[NeedKind.Chrome]}`;

    return { ...base, headline: NEED_HEADLINES[NeedKind.Chrome], detail, needsBrowser: true };
  }

  const need = situation.jobs.find((job) => job.classification.need !== null)?.classification.need;
  if (!need) {
    return null;
  }

  return { ...base, headline: NEED_HEADLINES[need], detail: NEED_DETAILS[need], needsBrowser: false };
}

function calmDetail(jobs: MonitorJob[]): string {
  if (jobs.length === 0) {
    return "Không có video nào đang làm và không có gì hỏng.";
  }

  const count = `${jobs.length} video đang làm, không có gì hỏng.`;
  const hours = jobs.flatMap((job) => job.schedule.hoursLeft ?? []);
  const isAnyLate = jobs.some((job) => job.schedule.state === ScheduleState.Late);
  if (hours.length === 0 || isAnyLate) {
    return count;
  }

  const nearest = Math.min(...hours);
  const nearestHours = Math.floor(nearest);

  return `${count} Video gần giờ đăng nhất còn ${nearestHours} giờ.`;
}

function faultVerdict({ faults, need }: { faults: MonitorFault[]; need: Verdict | null }): Verdict {
  const named = faults.slice(0, JOB_PREVIEW_LIMIT).map((fault) => fault.title).join(", ");
  const needsBrowser = need?.needsBrowser ?? false;
  const chrome = needsBrowser ? ` ${NEED_HEADLINES[NeedKind.Chrome]}` : "";
  const headline = `Có ${faults.length} chỗ hỏng cần bạn bấm.`;

  return { tone: VerdictTone.Bad, headline, detail: `${named}.${chrome}`, needsBrowser, isPaused: false };
}

/**
 * Câu kết luận đầu trang: tạm dừng, rồi hỏng, rồi cần bạn, rồi ổn.
 * @param situation - tạm dừng, mục hỏng, video đang làm, Chrome
 * @returns kết luận
 */
export function buildVerdict(situation: VerdictInput): Verdict {
  const { isPaused, faults, jobs } = situation;
  if (isPaused) {
    const detail = "Máy không gọi AI cho tới khi bạn cho chạy lại. Lượt đã gửi vẫn chạy nốt.";

    return { tone: VerdictTone.You, headline: "AI đang tạm dừng.", detail, needsBrowser: false, isPaused };
  }

  const need = needVerdict(situation);
  if (faults.length > 0) {
    return faultVerdict({ faults, need });
  }

  if (need) {
    return need;
  }

  const machine = jobs.length === 0 ? "Máy đang rảnh." : "Máy đang chạy ổn.";

  return { tone: VerdictTone.Ok, headline: `${machine} ${NOTHING_TO_DO}`, detail: calmDetail(jobs), needsBrowser: false, isPaused };
}
