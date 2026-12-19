import { clockVn, vnDayIndex } from "@/lib/home-schedule";
import type { StoryRow } from "./board";
import { StoryStage } from "./enums/StoryStage.enum";
import { Urgency } from "./enums/Urgency.enum";
import type { StoryFlow } from "./flow";

/** Phần trăm tối đa của thanh tiến độ. */
const PERCENT_FULL = 100;

/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";

/** Chữ khi chưa hẹn giờ đăng. */
const NO_SCHEDULE_TEXT = "Chưa hẹn giờ";

/** Câu cuối của lời tóm tắt khi còn việc. */
const WORK_TOP_DOWN_TEXT = "Làm từ trên xuống là xong.";

/** Ba nhóm việc trên Hôm nay. */
export interface TodayGroups {
  /** Việc gấp: kênh đang chậm hoặc lỡ giờ đăng. */
  urgent: StoryRow[];
  /** Việc đến lượt chủ kênh. */
  yours: StoryRow[];
  /** Việc máy đang tự làm. */
  machine: StoryRow[];
}

/** Số việc cần chủ kênh. */
export interface OwnerTaskCount {
  /** Gấp + đến lượt bạn. */
  owner: number;
  /** Riêng việc gấp. */
  urgent: number;
}

/** Hạn hiện ở mỗi dòng. */
export interface DeadlineLabel {
  /** Chữ hạn, rỗng khi bước không có hạn. */
  text: string;
  /** Đã quá giờ hẹn đăng. */
  isOverdue: boolean;
}

/** Số liệu kiếm tiền của một kênh. */
export interface ChannelProgressInput {
  /** Giờ xem 12 tháng; null khi chưa có số. */
  hours: number | null;
  /** Mốc giờ xem. */
  goalHours: number;
  /** Số đăng ký; null khi chưa có số. */
  subs: number | null;
  /** Mốc đăng ký. */
  goalSubs: number;
}

/** Nhận xét một câu và phần trăm hai thanh tới mốc. */
export interface ChannelProgress {
  /** Một câu nhận xét bằng lời thường. */
  sentence: string;
  /** Phần trăm giờ xem tới mốc (0–100). */
  hoursPercent: number;
  /** Phần trăm đăng ký tới mốc (0–100). */
  subsPercent: number;
}

/**
 * Chia các chương thành ba nhóm của Hôm nay; chương đã đăng không hiện.
 * @param rows - hàng bảng đã xếp gấp trước
 * @returns ba nhóm, giữ thứ tự đầu vào trong từng nhóm
 */
export function groupTodayRows(rows: StoryRow[]): TodayGroups {
  const inGroup = (urgency: Urgency) => rows.filter((row) => row.flow.urgency === urgency);

  return { urgent: inGroup(Urgency.Urgent), yours: inGroup(Urgency.Yours), machine: inGroup(Urgency.Machine) };
}

/**
 * Đếm việc cần chủ kênh.
 * @param groups - ba nhóm của Hôm nay
 * @returns tổng việc cần chủ kênh và riêng việc gấp
 */
export function countOwnerTasks(groups: TodayGroups): OwnerTaskCount {
  return { owner: groups.urgent.length + groups.yours.length, urgent: groups.urgent.length };
}

/**
 * Câu tóm tắt dưới tiêu đề Hôm nay.
 * @param groups - ba nhóm của Hôm nay
 * @returns câu tóm tắt số việc và số việc gấp
 */
export function describeTodaySummary(groups: TodayGroups): string {
  const { owner, urgent } = countOwnerTasks(groups);
  if (owner === 0) {
    return "Hết việc rồi, máy đang tự làm phần còn lại.";
  }

  const urgentText = urgent > 0 ? `trong đó ${urgent} việc gấp` : "chưa có việc nào gấp";

  return `${owner} việc cần bạn, ${urgentText}. ${WORK_TOP_DOWN_TEXT}`;
}

/** Cách hiện ngày/tháng của giờ hẹn theo giờ Việt Nam. */
const DEADLINE_DATE_FORMAT: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" };

/**
 * Chữ hạn khi chưa quá hẹn: "Hẹn 19:00 nay" hoặc "Hẹn 19:00 21/12".
 * @param publishAt - giờ hẹn đăng
 * @param now - bây giờ
 * @returns chữ hạn
 */
function upcomingDeadlineText(publishAt: Date, now: Date): string {
  const time = clockVn(publishAt);
  const isToday = vnDayIndex(publishAt) === vnDayIndex(now);
  const whenText = isToday ? "nay" : publishAt.toLocaleDateString("en-GB", DEADLINE_DATE_FORMAT);

  return `Hẹn ${time} ${whenText}`;
}

/**
 * Chữ hạn của một dòng: quá hẹn, hẹn hôm nay, hẹn ngày khác hoặc chưa hẹn giờ.
 * @param flow - giờ hẹn, cờ quá hẹn và bước hiện tại của chương
 * @param now - bây giờ
 * @returns chữ hạn và cờ quá hẹn
 */
export function describeDeadline(flow: Pick<StoryFlow, "publishAt" | "isOverdue" | "stage">, now: Date): DeadlineLabel {
  const { publishAt, isOverdue, stage } = flow;
  if (!publishAt) {
    const text = stage === StoryStage.ReviewVideo ? NO_SCHEDULE_TEXT : "";

    return { text, isOverdue };
  }

  const text = isOverdue ? `Quá hẹn ${clockVn(publishAt)}` : upcomingDeadlineText(publishAt, now);

  return { text, isOverdue };
}

/**
 * Phần trăm tới mốc, chặn ở 0–100.
 * @param current - số hiện có, null khi chưa có số
 * @param goal - mốc
 * @returns phần trăm làm tròn
 */
function percentOfGoal(current: number | null, goal: number): number {
  if (current === null || goal <= 0) {
    return 0;
  }

  const ratio = current / goal;
  const percent = Math.round(ratio * PERCENT_FULL);

  return Math.min(PERCENT_FULL, percent);
}

/**
 * Nhận xét khi chỉ một trong hai số có: nói đúng phần có số, phần chưa có thì nói chưa có (không coi là 0).
 * @param figures - giờ xem, đăng ký và hai mốc; đúng một trong hai số là null
 * @returns một câu
 */
function describePartialProgress(figures: ChannelProgressInput): string {
  const { hours, goalHours, subs, goalSubs } = figures;
  const isHoursKnown = hours !== null;
  const known = isHoursKnown ? hours : subs;
  const goal = isHoursKnown ? goalHours : goalSubs;
  const knownLabel = isHoursKnown ? "giờ xem" : "người đăng ký";
  const unknownLabel = isHoursKnown ? "người đăng ký" : "giờ xem";
  const missing = Math.max(0, goal - (known ?? 0));
  if (missing === 0) {
    return `Đã đủ mốc ${knownLabel}; chưa có số ${unknownLabel}.`;
  }

  const missingText = Math.round(missing).toLocaleString(LOCALE);

  return `Còn thiếu ${missingText} ${knownLabel} tới mốc kiếm tiền; chưa có số ${unknownLabel}.`;
}

/**
 * Nhận xét một câu về tiến độ kiếm tiền của kênh.
 * @param figures - giờ xem, đăng ký và hai mốc
 * @returns câu nhận xét và phần trăm hai thanh
 */
export function describeChannelProgress(figures: ChannelProgressInput): ChannelProgress {
  const { hours, goalHours, subs, goalSubs } = figures;
  const hoursPercent = percentOfGoal(hours, goalHours);
  const subsPercent = percentOfGoal(subs, goalSubs);
  if (hours === null && subs === null) {
    return { sentence: "Chưa có số liệu giờ xem và người đăng ký.", hoursPercent, subsPercent };
  }

  if (hours === null || subs === null) {
    const sentence = describePartialProgress(figures);

    return { sentence, hoursPercent, subsPercent };
  }

  const missingHours = Math.max(0, goalHours - hours);
  const missingSubs = Math.max(0, goalSubs - subs);
  if (missingHours === 0 && missingSubs === 0) {
    return { sentence: "Đã đủ cả hai mốc bật kiếm tiền.", hoursPercent, subsPercent };
  }

  const hoursText = `${Math.round(missingHours).toLocaleString(LOCALE)} giờ xem`;
  const subsText = `${Math.round(missingSubs).toLocaleString(LOCALE)} người đăng ký`;
  const missingParts = [missingHours > 0 ? hoursText : null, missingSubs > 0 ? subsText : null].filter((part) => part !== null);

  const missingText = missingParts.join(" và ");
  const sentence = `Còn thiếu ${missingText} tới mốc kiếm tiền.`;

  return { sentence, hoursPercent, subsPercent };
}
