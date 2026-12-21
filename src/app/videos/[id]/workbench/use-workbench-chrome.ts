import { EDITOR_BLOCK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import type { WorkbenchEditorBundle } from "./load-workbench";
import { pickPrimaryAction, workbenchChip } from "./primary-action";
import { resolvePrimaryHandler, type PrimaryHandlers } from "./primary-handler";
import { describeStatusStrip } from "./status-strip";
import { summarizeRetell, type WorkbenchTracks } from "./workbench-tracks";
import type { WorkbenchDetailView } from "./workbench-view";

/** Dữ kiện dựng thanh trên và dải trạng thái. */
export interface WorkbenchChromeSource {
  /** Phần trang video đã chuyển thành dữ liệu thuần. */
  view: WorkbenchDetailView;
  /** Mô hình bốn làn. */
  tracks: WorkbenchTracks;
  /** Dữ liệu biên tập Chuyện đời, null với kênh khác. */
  editor: WorkbenchEditorBundle | null;
  /** Các việc nút chính có thể chạy. */
  handlers: PrimaryHandlers;
  /** Một thao tác đang chạy. */
  isBusy: boolean;
  /** Lỗi của thao tác vừa bấm, null khi không lỗi. */
  actionError: string | null;
}

/**
 * Lý do Duyệt bị khoá khi còn thay đổi chưa xuất: nút chính là Xuất video nên lý do này chỉ hiện ở dải trạng thái.
 *
 * @param editor - Dữ liệu biên tập, null với kênh khác.
 * @returns Câu lý do, null khi Duyệt không bị khoá vì thay đổi chưa xuất.
 */
function unexportedReason(editor: WorkbenchEditorBundle | null): string | null {
  const block = editor?.desk.decision.block ?? null;
  if (!editor?.hasExportChanges || block === null) return null;

  return EDITOR_BLOCK_MESSAGE[block];
}

/**
 * Chọn nút chính, việc khi bấm, chip trạng thái, dải trạng thái và việc đăng lại cho thanh trên.
 *
 * @param source - Dữ liệu video, làn, biên tập, các việc và trạng thái bận.
 * @returns Nút chính, việc chạy khi bấm, chip, nội dung dải và việc đăng lại (null khi không có).
 */
export function useWorkbenchChrome({ view, tracks, editor, handlers, isBusy, actionError }: WorkbenchChromeSource) {
  const activeJob = editor?.activeJob ?? false;
  const hasExportChanges = editor?.hasExportChanges ?? false;
  const editRestriction = editor?.editRestriction ?? null;
  const decision = editor?.desk.decision ?? null;
  const job = editor?.job ?? null;
  const primary = pickPrimaryAction({ activeJob, hasExportChanges, editRestriction, busy: isBusy, decision, box: view.box });
  const onPrimary = resolvePrimaryHandler(primary, handlers);
  const lockedReason = primary.lockedReason ?? unexportedReason(editor);
  const stripView = describeStatusStrip({
    steps: view.steps, runningLine: view.runningLine, runningFraction: view.runningFraction, isLive: view.refreshMs !== null,
    hasExportChanges, job, lockedReason, editRestriction, retell: summarizeRetell(tracks), failureText: view.failureText, actionError,
  });
  const jobStatus = job?.status ?? null;
  const chip = workbenchChip({ phase: view.phase, jobStatus, hasExportChanges });
  const isRepublishable = view.box.secondary?.kind === OwnerActionKind.Republish;
  const onRepublish = isRepublishable ? handlers.owner[OwnerActionKind.Republish] : null;

  return { primary, onPrimary, stripView, chip, onRepublish };
}
