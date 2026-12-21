import { SECONDS_PER_MINUTE } from "@/lib/storyboard/constants/storyboard.constant";
import {
  CHAPTER_FLOW_DETAIL_TEXT,
  CHAPTER_FLOW_TIME_ZONE,
  CHAPTER_FLOW_WHERE,
  FLOW_STAMP_PARTS,
  MS_PER_SECOND,
  TWO_DIGIT,
} from "./constants/chapter-page.constant";
import { ChapterFlowDetail } from "./enums/ChapterFlowDetail.enum";

/** Dòng phụ của một bước: mã kèm các giá trị thô để dựng chữ. */
export interface ChapterFlowDetailValue {
  /** Mã dòng phụ. */
  code: ChapterFlowDetail;
  /** Thời điểm, ISO, dùng cho mã Stamp. */
  at?: string;
  /** Hồi đang viết hoặc dừng. */
  act?: number;
  /** Số hồi của truyện (đi kèm `act`). */
  actTotal?: number;
  /** Thời gian đã chạy, mili giây. */
  elapsedMs?: number;
  /** Điểm Doctor hoặc QC. */
  score?: number;
  /** Chữ nguyên văn cho mã Text. */
  text?: string;
}

/**
 * Giờ theo múi giờ Việt Nam, dạng "18/12 14:02".
 * @param moment - Thời điểm cần hiển thị.
 * @returns Chuỗi ngày/tháng giờ:phút.
 */
export function formatFlowStamp(moment: Date): string {
  const formatter = new Intl.DateTimeFormat("vi-VN", {
    timeZone: CHAPTER_FLOW_TIME_ZONE, day: TWO_DIGIT, month: TWO_DIGIT, hour: TWO_DIGIT, minute: TWO_DIGIT, hourCycle: "h23",
  });
  const parts = formatter.formatToParts(moment);
  const part = (type: string): string => parts.find((entry) => entry.type === type)?.value ?? "";
  const { day, month, hour, minute } = FLOW_STAMP_PARTS;
  const stamp = `${part(day)}/${part(month)} ${part(hour)}:${part(minute)}`;

  return stamp;
}

/**
 * Thời gian đã chạy dạng "45 giây", "4 phút", "2 phút 40".
 * @param elapsedMs - Số mili giây đã chạy.
 * @returns Chuỗi thời gian; số âm tính là 0 giây.
 */
export function formatFlowElapsed(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / MS_PER_SECOND));
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;

  if (minutes === 0) {
    return `${seconds} giây`;
  }

  const detail = seconds === 0 ? `${minutes} phút` : `${minutes} phút ${seconds}`;

  return detail;
}

/**
 * Chữ chỉ vị trí viết: có hồi thì "Hồi 3/5" (hoặc "Lỗi ở hồi 3"), không thì câu chung.
 * @param detail - Dòng phụ của bước.
 * @returns Chữ vị trí.
 */
function whereText(detail: ChapterFlowDetailValue): string {
  const failed = detail.code === ChapterFlowDetail.WriteFailed;
  const template = failed ? CHAPTER_FLOW_WHERE.failedAct : CHAPTER_FLOW_WHERE.writingAct;
  const generic = failed ? CHAPTER_FLOW_WHERE.failedGeneric : CHAPTER_FLOW_WHERE.writingGeneric;

  if (detail.act === undefined) {
    return generic;
  }

  const withAct = template.replace("{act}", String(detail.act));

  return withAct.replace("{total}", String(detail.actTotal ?? ""));
}

/**
 * Chữ hiển thị của dòng phụ một bước, dựng từ mẫu trong bảng hằng.
 * @param detail - Dòng phụ gồm mã và giá trị thô.
 * @returns Chữ tiếng Việt.
 */
export function flowDetailText(detail: ChapterFlowDetailValue): string {
  const template = CHAPTER_FLOW_DETAIL_TEXT[detail.code];
  const at = detail.at ? formatFlowStamp(new Date(detail.at)) : "";
  const elapsed = formatFlowElapsed(detail.elapsedMs ?? 0);
  const score = detail.score === undefined ? "" : String(Math.round(detail.score));

  const where = whereText(detail);
  const filled = template.replace("{at}", at).replace("{where}", where).replace("{elapsed}", elapsed).replace("{score}", score);

  return filled.replace("{text}", detail.text ?? "");
}
