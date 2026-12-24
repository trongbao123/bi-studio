import { clockVn, vnDayIndex } from "@/lib/home-schedule";
import { livePercent } from "@/lib/studio";
import { HOURS_PER_DAY, MINUTES_PER_HOUR, MONITOR_DAY_FORMAT, STATUS_QUEUED } from "./constants/monitor.constant";
import { MonitorStage } from "./enums/MonitorStage.enum";
import { MonitorState } from "./enums/MonitorState.enum";
import { NeedKind } from "./enums/NeedKind.enum";
import { ScheduleState } from "./enums/ScheduleState.enum";
import type { Classification, MonitorJob, Schedule } from "./monitor.types";

/** Hai dòng chữ của một cột. */
export interface TextPair {
  /** Dòng chính. */
  main: string;
  /** Dòng phụ. */
  sub: string;
}

/** Chữ của một dòng video đang làm. */
export interface JobText {
  /** Đang ở đâu trong chặng. */
  note: string;
  /** Còn bao lâu. */
  left: TextPair;
  /** Hẹn đăng. */
  when: TextPair;
  /** Phần trăm của chặng đang làm; null khi không đếm được. */
  percent: number | null;
}

const LONG_WAIT_HOURS = 48;

const UNKNOWN_LEFT = "Chưa đoán được";

const SCHEDULE_WORDS: Record<ScheduleState, string> = {
  [ScheduleState.OnTime]: "kịp",
  [ScheduleState.Watch]: "để ý",
  [ScheduleState.Tight]: "sát giờ",
  [ScheduleState.Late]: "trễ",
  [ScheduleState.Unscheduled]: "",
};

const COUNT_NOTES: Record<MonitorStage, { verb: string; unit: string }> = {
  [MonitorStage.Title]: { verb: "Đang làm tiêu đề, mô tả", unit: "bước" },
  [MonitorStage.Voice]: { verb: "Đọc xong", unit: "đoạn" },
  [MonitorStage.Art]: { verb: "Vẽ xong", unit: "ảnh" },
  [MonitorStage.Video]: { verb: "Dựng xong", unit: "cảnh" },
  [MonitorStage.Publish]: { verb: "Đăng xong", unit: "phần" },
};

const STAGE_NOTES: Record<MonitorStage, string> = {
  [MonitorStage.Title]: "Đang làm tiêu đề, mô tả.",
  [MonitorStage.Voice]: "Đang đọc giọng.",
  [MonitorStage.Art]: "Đang vẽ ảnh.",
  [MonitorStage.Video]: "Đang dựng video.",
  [MonitorStage.Publish]: "Đang đăng lên YouTube.",
};

const NEED_NOTES: Record<NeedKind, string> = {
  [NeedKind.Chrome]: "Chờ Chrome làm tiếp",
  [NeedKind.ChatLimit]: "ChatGPT đã hết lượt vẽ",
  [NeedKind.ImageFailing]: "Có ảnh vẽ mãi không được",
};

/**
 * @param minutes - số phút
 * @returns "12 phút", "5 giờ" hoặc "3 ngày"
 */
export function durationWords(minutes: number): string {
  if (minutes < MINUTES_PER_HOUR) {
    const whole = Math.max(1, Math.round(minutes));

    return `${whole} phút`;
  }

  const hours = Math.round(minutes / MINUTES_PER_HOUR);
  const days = Math.floor(hours / HOURS_PER_DAY);
  const words = hours < LONG_WAIT_HOURS ? `${hours} giờ` : `${days} ngày`;

  return words;
}

function isSameDay({ at, now }: { at: Date; now: Date }): boolean {
  return vnDayIndex(at) === vnDayIndex(now);
}

/**
 * @param input - thời điểm và bây giờ
 * @returns "19:00", khác hôm nay thì thêm ngày: "19:00 25/12"
 */
export function momentWords({ at, now }: { at: Date; now: Date }): string {
  const clock = clockVn(at);
  const day = MONITOR_DAY_FORMAT.format(at);
  const words = isSameDay({ at, now }) ? clock : `${clock} ${day}`;

  return words;
}

function countText({ stage, done, total }: Classification): string {
  const { unit } = COUNT_NOTES[stage];
  const text = total === null ? "" : `${done ?? 0} trên ${total} ${unit}`;

  return text;
}

function needNote({ need, counted }: { need: NeedKind; counted: string }): string {
  const reason = NEED_NOTES[need];
  const note = counted ? `${reason}: ${counted}.` : `${reason}.`;

  return note;
}

function progressNote({ stage, isQueued, counted }: { stage: MonitorStage; isQueued: boolean; counted: string }): string {
  if (!counted) {
    const idleNote = isQueued ? "Đang xếp hàng chờ máy." : STAGE_NOTES[stage];

    return idleNote;
  }

  const isChromeDrawing = isQueued && stage === MonitorStage.Art;
  const lead = isChromeDrawing ? "Chrome đang vẽ:" : COUNT_NOTES[stage].verb;

  return `${lead} ${counted}.`;
}

function noteOf({ classification, status }: MonitorJob): string {
  const { stage, need, isJoining, isWaitingQuota } = classification;
  const counted = countText(classification);
  if (need !== null) {
    return needNote({ need, counted });
  }

  if (isWaitingQuota) {
    return "AI đang hết lượt, có lượt lại thì máy tự chạy tiếp.";
  }

  if (isJoining) {
    return "Đang ghép bản cuối. Đoạn này không báo số, máy vẫn báo còn sống.";
  }

  const isQueued = status === STATUS_QUEUED;

  return progressNote({ stage, isQueued, counted });
}

function leftOf({ state, etaMinutes, idleMinutes, isJoining }: Classification): TextPair {
  const idle = durationWords(idleMinutes);
  if (state === MonitorState.NeedsOwner) {
    return { main: "Đang đứng", sub: `đã ${idle}` };
  }

  if (state === MonitorState.Slow) {
    return { main: "Chậm hơn thường lệ", sub: `${idle} chưa nhích` };
  }

  if (etaMinutes !== null) {
    const eta = durationWords(etaMinutes);

    return { main: `Khoảng ${eta}`, sub: "riêng bước này" };
  }

  const sub = isJoining ? `${idle} ở đoạn ghép` : "";

  return { main: UNKNOWN_LEFT, sub };
}

function scheduleSub({ state, hoursLeft }: Schedule): string {
  const minutes = Math.abs(hoursLeft ?? 0) * MINUTES_PER_HOUR;
  const words = durationWords(minutes);
  const text = state === ScheduleState.Late ? `Đã trễ ${words}` : `Còn ${words}, ${SCHEDULE_WORDS[state]}`;

  return text;
}

function whenOf({ publishAt, schedule, now }: Pick<MonitorJob, "publishAt" | "schedule"> & { now: Date }): TextPair {
  if (!publishAt) {
    return { main: "Chưa xếp giờ", sub: "" };
  }

  const moment = momentWords({ at: publishAt, now });
  const main = isSameDay({ at: publishAt, now }) ? `${moment} hôm nay` : moment;
  const sub = scheduleSub(schedule);

  return { main, sub };
}

/**
 * @param input - video đang làm và bây giờ
 * @returns chữ của dòng
 */
export function describeJob({ job, now }: { job: MonitorJob; now: Date }): JobText {
  const { classification, publishAt, schedule } = job;
  const { done, total } = classification;
  const ratio = total === null ? null : (done ?? 0) / total;
  const percent = livePercent(ratio);
  const note = noteOf(job);
  const left = leftOf(classification);
  const when = whenOf({ publishAt, schedule, now });

  return { note, left, when, percent };
}
