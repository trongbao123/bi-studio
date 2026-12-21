import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import type { RadioEditorProps } from "../edit/use-radio-draft";
import type { StripStep } from "../timeline/step-strip";
import type { RetellSummary } from "./workbench-tracks";
import { CHIP_EXPORT_QUEUED, CHIP_EXPORT_RUNNING, JOB_FAILED_TEXT, MAX_NAMED_SEGMENTS } from "./constants/workbench.constant";
import { WorkbenchTone } from "./enums/WorkbenchTone.enum";

/** Dữ kiện quyết định dải trạng thái dưới thanh trên. */
export interface StatusStripInput {
  /** Sáu bước của pipeline. */
  steps: StripStep[];
  /** Dòng tiến độ của bước đang chạy. */
  runningLine: string | null;
  /** Tỉ lệ hoàn thành 0–1 của bước đang chạy. */
  runningFraction: number | null;
  /** Video còn đang dựng (trang đang tự làm mới). */
  isLive: boolean;
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  hasExportChanges: boolean;
  /** Lượt xuất gần nhất. */
  job: RadioEditorProps["job"];
  /** Lý do nút chính đang khoá. */
  lockedReason: string | null;
  /** Lý do không sửa được video. */
  editRestriction: string | null;
  /** Các câu và đoạn cần đọc lại. */
  retell: RetellSummary;
  /** Lý do dựng lỗi, null khi không lỗi. */
  failureText: string | null;
  /** Lỗi của thao tác chủ kênh vừa bấm. */
  actionError: string | null;
  /** Thông báo thành công của thao tác chủ kênh vừa bấm. */
  actionOk: string | null;
}

/** Nội dung dải trạng thái; `tone` null nghĩa là không hiện dải. */
export interface StatusStripView {
  /** Màu dải, null khi không có gì đáng báo. */
  tone: WorkbenchTone | null;
  /** Sáu bước kèm trạng thái, null khi dải không cần. */
  steps: StripStep[] | null;
  /** Câu hiển thị. */
  message: string;
  /** Tỉ lệ 0–1 của thanh tiến độ, null khi không có thanh. */
  fraction: number | null;
}

/** Dải không hiện. */
const HIDDEN: StatusStripView = { tone: null, steps: null, message: "", fraction: null };

/**
 * Ghép tên các đoạn thành một cụm, tối đa vài đoạn đầu.
 *
 * @param segmentIndexes - Chỉ số đoạn đếm từ 0.
 * @returns Ví dụ "đoạn 9 và đoạn 15" hoặc "đoạn 1, đoạn 2, đoạn 3 và 1 đoạn khác".
 */
function namedSegments(segmentIndexes: readonly number[]): string {
  const shown = segmentIndexes.slice(0, MAX_NAMED_SEGMENTS).map((index) => `đoạn ${index + 1}`);
  const hiddenCount = segmentIndexes.length - shown.length;
  const last = shown[shown.length - 1];
  const head = shown.slice(0, -1).join(", ");
  const withHidden = `${shown.join(", ")} và ${hiddenCount} đoạn khác`;
  if (hiddenCount > 0) return withHidden;
  if (shown.length === 1) return last;

  const joined = `${head} và ${last}`;

  return joined;
}

/**
 * Câu báo các phần cần đọc lại.
 *
 * @param retell - Số câu và các đoạn cần đọc lại.
 * @returns Câu báo; rỗng khi không có gì cần đọc lại.
 */
function retellMessage({ cueCount, segmentIndexes }: RetellSummary): string {
  if (segmentIndexes.length === 0) return "";

  const amount = cueCount > 0 ? `${cueCount} câu` : `${segmentIndexes.length} đoạn`;
  const message = `Có ${amount} cần đọc lại, ở ${namedSegments(segmentIndexes)}.`;

  return message;
}

/**
 * Nội dung dải khi lượt xuất đang chạy hoặc vừa lỗi.
 *
 * @param input - Dữ kiện của dải.
 * @returns Dải xanh khi đang chờ hoặc đang xuất, dải đỏ khi lỗi mà còn thay đổi chưa xuất, không thì null.
 */
function jobView({ job, hasExportChanges }: StatusStripInput): StatusStripView | null {
  if (job === null) return null;

  const isActive = job.status === RadioJobStatus.Queued || job.status === RadioJobStatus.Running;
  const isFailed = job.status === RadioJobStatus.Failed && hasExportChanges;
  if (!isActive && !isFailed) return null;

  const activeText = job.status === RadioJobStatus.Queued ? CHIP_EXPORT_QUEUED.text : CHIP_EXPORT_RUNNING.text;
  const text = job.summary || (isFailed ? JOB_FAILED_TEXT : activeText);
  const tone = isFailed ? WorkbenchTone.Bad : WorkbenchTone.Run;
  const message = `${text} · bản ${job.revision}`;

  return { tone, steps: null, message, fraction: null };
}

/**
 * Chọn nội dung dải trạng thái; thứ tự ưu tiên: lỗi thao tác, dựng lỗi, lượt xuất, đang dựng, cảnh báo.
 *
 * @param facts - Dữ kiện của dải.
 * @returns Nội dung dải; `tone` null khi không có gì đáng báo.
 */
export function describeStatusStrip(facts: StatusStripInput): StatusStripView {
  const { steps, runningLine, runningFraction, isLive, lockedReason, editRestriction, retell, failureText, actionError, actionOk } = facts;
  if (actionError) return { tone: WorkbenchTone.Bad, steps: null, message: actionError, fraction: null };
  if (actionOk) return { tone: WorkbenchTone.Done, steps: null, message: actionOk, fraction: null };
  if (failureText) return { tone: WorkbenchTone.Bad, steps, message: failureText, fraction: null };

  const fromJob = jobView(facts);
  if (fromJob) return fromJob;
  if (isLive && runningLine) return { tone: WorkbenchTone.Run, steps, message: runningLine, fraction: runningFraction };

  const warnings = [lockedReason, editRestriction, retellMessage(retell)].filter(Boolean);
  if (warnings.length === 0) return HIDDEN;

  const message = warnings.join(" ");

  return { tone: WorkbenchTone.Warn, steps: null, message, fraction: null };
}
