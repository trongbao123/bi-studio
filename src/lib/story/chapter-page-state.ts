import type { Chapter } from "@/db/schema";
import {
  CHAPTER_NOTE_FAILED_FALLBACK,
  CHAPTER_NO_CONTENT_REASON,
  CHAPTER_PRIMARY_LABELS,
  CHAPTER_TEXT_LOCKED_STATES,
  CHAPTER_WRITING_LABEL,
} from "./constants/chapter-page.constant";
import { WRITE_PROGRESS_STALE_MS } from "./constants/write-progress.constant";
import { ChapterProgressNoteKind } from "./enums/ChapterProgressNoteKind.enum";
import { ChapterMenuItem } from "./enums/ChapterMenuItem.enum";
import { ChapterPageState } from "./enums/ChapterPageState.enum";
import { ChapterPrimaryKind } from "./enums/ChapterPrimaryKind.enum";
import { ChapterSideTab } from "./enums/ChapterSideTab.enum";
import { ChapterStageView } from "./enums/ChapterStageView.enum";
import { ChapterStatus } from "./enums/ChapterStatus.enum";
import { WriteProgressStatus } from "./enums/WriteProgressStatus.enum";

/** Phần của tiến độ viết mà trang chương cần. */
export interface ChapterProgressSnapshot {
  /** Trạng thái lượt viết. */
  status: WriteProgressStatus;
  /** Lần cập nhật cuối, ISO. */
  updatedAt: string;
  /** Phần Writer đang viết, null ngoài bước Writer. */
  partIndex: number | null;
  /** Số phần Writer tối đa, null ngoài bước Writer. */
  partTotal: number | null;
  /** Lý do khi lượt viết lỗi hoặc ghi chú khi xong, vắng khi không biết. */
  reason?: string | null;
}

/** Đầu vào chọn trạng thái trang chương. */
export interface ChapterStateInput {
  /** Trạng thái duyệt của chương. */
  status: Chapter["status"];
  /** Lần lưu chương gần nhất. */
  chapterUpdatedAt: Date;
  /** Tiến độ viết đã lưu, null khi chưa từng viết. */
  progress: ChapterProgressSnapshot | null;
  /** Chương đã duyệt và video đang giữ để sửa kịch bản. */
  heldEditable: boolean;
  /** Giờ hiện tại, mili giây. */
  now: number;
}

/** Nút chính duy nhất của thanh trên. */
export interface ChapterPrimaryAction {
  /** Loại nút. */
  kind: ChapterPrimaryKind;
  /** Nhãn hiển thị, rỗng khi không có nút. */
  label: string;
  /** Nút bị tắt. */
  disabled: boolean;
  /** Lý do tắt, null khi không tắt. */
  reason: string | null;
  /** Đích liên kết, null khi nút không phải liên kết. */
  href: string | null;
}

/** Đầu vào chọn nút chính. */
export interface ChapterPrimaryInput {
  /** Trạng thái trang chương. */
  state: ChapterPageState;
  /** Chương đã có chữ. */
  hasContent: boolean;
  /** Lý do không được duyệt, null khi được duyệt. */
  blockedReason: string | null;
  /** Video chính của chương, null khi chưa có. */
  videoId: number | null;
  /** Tiến độ viết, null khi chưa từng viết. */
  progress: ChapterProgressSnapshot | null;
}

/** Đầu vào chọn mục menu ba chấm. */
export interface ChapterMenuInput {
  /** Trạng thái trang chương. */
  state: ChapterPageState;
  /** Loại nút chính đang hiện. */
  primaryKind: ChapterPrimaryKind;
  /** Video chính của chương, null khi chưa có. */
  videoId: number | null;
}

/**
 * Tiến độ có còn mới so với ngưỡng treo, mili giây kể từ lần cập nhật.
 * @param updatedAtMs - Lần cập nhật cuối, mili giây.
 * @param now - Giờ hiện tại, mili giây.
 * @returns Còn trong ngưỡng treo.
 */
function isProgressFresh(updatedAtMs: number, now: number): boolean {
  const age = now - updatedAtMs;

  return age <= WRITE_PROGRESS_STALE_MS;
}

/**
 * Trạng thái của trang chương theo thứ tự ưu tiên Writing, Error, Held, rồi theo status chương.
 * @param chapterFacts - Status, lần lưu, tiến độ và cờ Held của chương.
 * @returns Trạng thái trang chương.
 */
export function chapterPageState(chapterFacts: ChapterStateInput): ChapterPageState {
  const { status, chapterUpdatedAt, progress, heldEditable, now } = chapterFacts;
  const updatedAtMs = progress ? Date.parse(progress.updatedAt) : Number.NaN;
  const hasUsableProgress = progress !== null && !Number.isNaN(updatedAtMs);
  const newerThanSave = hasUsableProgress && updatedAtMs >= chapterUpdatedAt.getTime();
  const running = hasUsableProgress && progress.status === WriteProgressStatus.Running;
  const failed = hasUsableProgress && progress.status === WriteProgressStatus.Failed;
  const writing = running && isProgressFresh(updatedAtMs, now);
  const abandoned = running && !isProgressFresh(updatedAtMs, now);
  const errored = (failed || abandoned) && newerThanSave;

  if (writing) {
    return ChapterPageState.Writing;
  }

  if (errored) {
    return ChapterPageState.Error;
  }

  if (status === ChapterStatus.Approved && heldEditable) {
    return ChapterPageState.Held;
  }

  if (status === ChapterStatus.Outline) {
    return ChapterPageState.Outline;
  }

  if (status === ChapterStatus.Draft) {
    return ChapterPageState.PendingReview;
  }

  return ChapterPageState.Approved;
}

/**
 * Nhãn nút Busy: kèm phần x/y khi đang ở bước Writer.
 * @param progress - Tiến độ viết, null khi chưa có.
 * @returns Nhãn nút.
 */
function busyLabel(progress: ChapterProgressSnapshot | null): string {
  const inWriter = progress !== null && progress.partIndex !== null && progress.partTotal !== null;
  if (!inWriter) {
    return CHAPTER_WRITING_LABEL;
  }

  return `Đang viết, phần ${progress.partIndex}/${progress.partTotal}`;
}

/**
 * Nút duyệt: tắt khi có lỗi sự thật hoặc chương chưa có chữ.
 * @param primaryFacts - Dữ kiện chọn nút chính.
 * @returns Nút Duyệt chương, bật hoặc tắt kèm lý do.
 */
function approveAction(primaryFacts: ChapterPrimaryInput): ChapterPrimaryAction {
  const reason = primaryFacts.blockedReason ?? (primaryFacts.hasContent ? null : CHAPTER_NO_CONTENT_REASON);

  return { kind: ChapterPrimaryKind.Approve, label: CHAPTER_PRIMARY_LABELS.approve, disabled: reason !== null, reason, href: null };
}

/**
 * Nút chính của chương đã duyệt: xem video, hoặc không có nút khi chưa có video.
 * @param videoId - Video chính của chương, null khi chưa có.
 * @returns Nút Xem video hoặc nút rỗng.
 */
function approvedAction(videoId: number | null): ChapterPrimaryAction {
  if (videoId === null) {
    return { kind: ChapterPrimaryKind.None, label: "", disabled: true, reason: null, href: null };
  }

  return { kind: ChapterPrimaryKind.ViewVideo, label: CHAPTER_PRIMARY_LABELS.viewVideo, disabled: false, reason: null, href: `/videos/${videoId}` };
}

/**
 * Dựng nút luôn bật không có lý do tắt.
 * @param kind - Loại nút.
 * @param label - Nhãn hiển thị.
 * @returns Nút chính đang bật.
 */
function simpleAction(kind: ChapterPrimaryKind, label: string): ChapterPrimaryAction {
  return { kind, label, disabled: false, reason: null, href: null };
}

/**
 * Nút chính duy nhất cho trạng thái hiện tại.
 * @param primaryFacts - Dữ kiện chọn nút chính.
 * @returns Nút chính của thanh trên.
 */
export function chapterPrimaryAction(primaryFacts: ChapterPrimaryInput): ChapterPrimaryAction {
  switch (primaryFacts.state) {
    case ChapterPageState.Writing:
      return { kind: ChapterPrimaryKind.Busy, label: busyLabel(primaryFacts.progress), disabled: true, reason: null, href: null };
    case ChapterPageState.Error:
      return simpleAction(ChapterPrimaryKind.Write, CHAPTER_PRIMARY_LABELS.rewrite);
    case ChapterPageState.Held:
      return { kind: ChapterPrimaryKind.None, label: "", disabled: true, reason: null, href: null };
    case ChapterPageState.Outline:
      return simpleAction(ChapterPrimaryKind.Write, CHAPTER_PRIMARY_LABELS.write);
    case ChapterPageState.PendingReview:
      return approveAction(primaryFacts);
    case ChapterPageState.Approved:
      return approvedAction(primaryFacts.videoId);
  }
}

/**
 * Form sửa chữ chỉ mở khi chương không đang viết, không bị giữ và chưa duyệt.
 * @param state - Trạng thái trang chương.
 * @returns Được mở form sửa chữ.
 */
export function canEditChapter(state: ChapterPageState): boolean {
  return !CHAPTER_TEXT_LOCKED_STATES.includes(state);
}

/**
 * Các mục menu ba chấm theo thứ tự hiển thị.
 * @param menuFacts - Trạng thái, nút chính và video của chương.
 * @returns Danh sách mục menu.
 */
export function chapterMenuItems(menuFacts: ChapterMenuInput): ChapterMenuItem[] {
  const items: ChapterMenuItem[] = [];
  const hasVideo = menuFacts.videoId !== null;
  const primaryOpensVideo = menuFacts.primaryKind === ChapterPrimaryKind.ViewVideo;

  if (menuFacts.state === ChapterPageState.Approved) {
    items.push(ChapterMenuItem.Unapprove);
  }

  if (canEditChapter(menuFacts.state)) {
    items.push(ChapterMenuItem.EditText);
  }

  items.push(ChapterMenuItem.SeriesBoard);

  if (hasVideo && !primaryOpensVideo) {
    items.push(ChapterMenuItem.VideoProgress);
  }

  return items;
}

/**
 * Chế độ cột giữa mặc định: Thẻ cho chương mới có dàn ý, Đọc cho các chương còn lại.
 * @param status - Trạng thái duyệt của chương.
 * @returns Chế độ cột giữa.
 */
export function defaultStageView(status: Chapter["status"]): ChapterStageView {
  return status === ChapterStatus.Outline ? ChapterStageView.Cards : ChapterStageView.Read;
}

/**
 * Tab cột phải mặc định: Công cụ cho chương mới có dàn ý, Góp ý cho các chương còn lại.
 * @param status - Trạng thái duyệt của chương.
 * @returns Tab cột phải.
 */
export function defaultSideTab(status: Chapter["status"]): ChapterSideTab {
  return status === ChapterStatus.Outline ? ChapterSideTab.Tools : ChapterSideTab.Feedback;
}

/**
 * Giá trị tham số URL nếu là chuỗi đơn, ngược lại null.
 * @param raw - Giá trị thô của searchParams.
 * @returns Chuỗi đơn hoặc null.
 */
function singleParam(raw: string | string[] | undefined): string | null {
  return typeof raw === "string" ? raw : null;
}

/**
 * Chế độ giữa từ `?view=`; giá trị ngoài danh sách trả về mặc định.
 * @param raw - Giá trị thô của `view`.
 * @param status - Trạng thái duyệt của chương.
 * @returns Chế độ cột giữa.
 */
export function stageViewOf(raw: string | string[] | undefined, status: Chapter["status"]): ChapterStageView {
  const value = singleParam(raw);
  const allowed = Object.values(ChapterStageView).find((view) => view === value);

  return allowed ?? defaultStageView(status);
}

/**
 * Tab phải từ `?tab=`; giá trị ngoài danh sách trả về mặc định.
 * @param raw - Giá trị thô của `tab`.
 * @param status - Trạng thái duyệt của chương.
 * @returns Tab cột phải.
 */
export function sideTabOf(raw: string | string[] | undefined, status: Chapter["status"]): ChapterSideTab {
  const value = singleParam(raw);
  const allowed = Object.values(ChapterSideTab).find((tab) => tab === value);

  return allowed ?? defaultSideTab(status);
}

/**
 * Lượt viết vừa kết thúc: trước đó có lượt đang chạy, giờ không còn lượt nào đang chạy.
 * @param wasRunning - Lần hỏi trước có lượt đang chạy.
 * @param items - Các lượt tiến độ lần hỏi này.
 * @returns Cần tải lại trang để lấy bản vừa viết.
 */
export function writeJustSettled(wasRunning: boolean, items: readonly Pick<ChapterProgressSnapshot, "status">[]): boolean {
  const stillRunning = items.some((item) => item.status === WriteProgressStatus.Running);

  return wasRunning && !stillRunning;
}

/**
 * Các lượt tiến độ nên hiện thẻ: khi `runningOnly` chỉ giữ lượt đang chạy và còn cập nhật trong ngưỡng treo.
 * @param items - Các lượt tiến độ đã tải.
 * @param now - Giờ hiện tại, mili giây.
 * @param runningOnly - Chỉ hiện lượt đang chạy.
 * @returns Các lượt cần hiện.
 */
export function visibleWriteProgress<T extends Pick<ChapterProgressSnapshot, "status" | "updatedAt">>(items: readonly T[], now: number, runningOnly: boolean): T[] {
  if (!runningOnly) {
    return [...items];
  }

  const isLive = (item: T): boolean => {
    const updatedAtMs = Date.parse(item.updatedAt);
    const running = item.status === WriteProgressStatus.Running;

    return running && !Number.isNaN(updatedAtMs) && isProgressFresh(updatedAtMs, now);
  };

  return items.filter(isLive);
}

/** Ghi chú về lượt viết gần nhất cho chủ kênh. */
export interface ChapterProgressNote {
  /** Loại ghi chú. */
  kind: ChapterProgressNoteKind;
  /** Lý do hiển thị. */
  reason: string;
}

/** Đầu vào chọn ghi chú lượt viết. */
export interface ChapterProgressNoteInput {
  /** Trạng thái trang chương. */
  state: ChapterPageState;
  /** Tiến độ viết đã lưu, null khi chưa từng viết. */
  progress: ChapterProgressSnapshot | null;
  /** Lần lưu chương gần nhất. */
  chapterUpdatedAt: Date;
}

/**
 * Ghi chú về lượt viết gần nhất: lý do lỗi khi trang ở Error; lý do kèm lượt viết đã xong (dưới ngưỡng, trượt cổng mở đầu)
 * khi lượt đó mới hơn lần lưu chương, để chủ kênh thấy trước khi duyệt.
 * @param noteInput - Trạng thái trang, tiến độ viết và lần lưu chương.
 * @returns Ghi chú, null khi không có gì cần báo.
 */
export function chapterProgressNote(noteInput: ChapterProgressNoteInput): ChapterProgressNote | null {
  const { state, progress, chapterUpdatedAt } = noteInput;

  if (state === ChapterPageState.Error) {
    return { kind: ChapterProgressNoteKind.Failed, reason: progress?.reason || CHAPTER_NOTE_FAILED_FALLBACK };
  }

  const updatedAtMs = progress ? Date.parse(progress.updatedAt) : Number.NaN;
  const hasFinishReason = Boolean(progress?.reason) && progress?.status === WriteProgressStatus.Done;
  const newerThanSave = !Number.isNaN(updatedAtMs) && updatedAtMs >= chapterUpdatedAt.getTime();
  const isFresh = hasFinishReason && newerThanSave;
  if (state === ChapterPageState.Writing || !isFresh) {
    return null;
  }

  return { kind: ChapterProgressNoteKind.Finished, reason: progress?.reason ?? "" };
}

/**
 * Khung viết bằng web chỉ dùng khi chương chưa duyệt và AI không đang viết (tránh dán đè lúc đang viết).
 * @param state - Trạng thái trang chương.
 * @returns Được dùng khung viết bằng web.
 */
export function canUseWebWrite(state: ChapterPageState): boolean {
  return state !== ChapterPageState.Writing && state !== ChapterPageState.Approved && state !== ChapterPageState.Held;
}
