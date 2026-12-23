"use client";

import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { noticeFromResult } from "./chapter-notice";
import { useChapterNav } from "./chapter-nav";
import { retryHeldChapterAction, type ActionState } from "@/app/actions";
import { HELD_EDIT_FORM_ID, HELD_SAVING_LABEL } from "@/lib/story/constants/chapter-page.constant";
import { NotebookEditor } from "./notebook-editor";
import { useHeldNotebook } from "./use-held-notebook";

/** Chữ nút lưu. */
const SAVE_LABEL = "Lưu và dựng lại";

/** Server snapshot used to locate warnings before editing. */
interface EditorProps {
  /** Revision shown when the form opened. */
  source: { chapterId: number; videoId: number; version: string };
  /** Original chapter text. */
  content: string;
  /** Editorial findings for the original text. */
  issues: string[];
  /** First misplaced invitation in the original text. */
  invitation?: { text: string; position: number; offset: number };
  /** Nhãn các hồi của trang, phần tử đầu là hồi 1; rỗng khi không có dữ liệu hồi. */
  actLabels?: string[];
  /** Số hồi của từng khối của `content`; rỗng khi không có dữ liệu hồi. */
  blockActs?: number[];
  /** Lý do bị giữ đã lưu cùng video; null khi không có. */
  holdReason?: string | null;
}

/** Thuộc tính băng lý do bị giữ. */
interface WarningBarProps {
  /** Mã video đang giữ. */
  videoId: number;
  /** Cảnh báo biên tập của bản gốc. */
  issues: string[];
  /** Lời mời đặt sai chỗ đã định vị. */
  invitation?: EditorProps["invitation"];
  /** Lý do bị giữ đã lưu. */
  holdReason: string | null;
  /** Số khối có vạch đỏ. */
  warningCount: number;
  /** Cảnh báo đã nhảy tới, -1 khi chưa nhảy. */
  cursor: number;
  /** Nhảy tới cảnh báo kế tiếp. */
  onJump: () => void;
}

/**
 * Câu chỉ việc cần làm: chỉ nhắc vạch đỏ khi thật sự có khối được đánh dấu.
 * @param warningCount - Số khối có vạch đỏ
 * @returns Câu chỉ dẫn
 */
function instructionOf(warningCount: number): string {
  if (warningCount > 0) {
    return "Sửa các khối có vạch đỏ rồi bấm Lưu và dựng lại.";
  }

  return "Sửa kịch bản nếu cần rồi bấm Lưu và dựng lại.";
}

/**
 * Các lý do bị giữ đang có dữ liệu: cảnh báo biên tập, lời mời đặt sai chỗ, lý do đã lưu.
 * @param props - Cảnh báo, lời mời và lý do đã lưu
 * @returns Đoạn lý do; nói rõ khi không có dữ liệu nào
 */
function reasonsOf({ issues, invitation, holdReason }: Pick<WarningBarProps, "issues" | "invitation" | "holdReason">): string {
  const invitationText = invitation ? `Lời mời “${invitation.text}” đặt ở ${invitation.position}% truyện.` : "";
  const storedReason = holdReason?.replace(/[.\s]+$/u, "");
  const storedText = storedReason ? `Lý do giữ: ${storedReason}.` : "";
  const reasons = [...issues, invitationText, storedText].filter(Boolean);
  if (reasons.length === 0) {
    return "Chưa ghi lại lý do giữ.";
  }

  return reasons.join(" ");
}

/**
 * Băng lý do bị giữ kèm nút nhảy tới từng khối cảnh báo.
 * @param props - Mã video, các lý do, số khối cảnh báo, vị trí đã nhảy tới và việc nhảy
 * @returns Băng một dải viền trái
 */
function WarningBar(props: WarningBarProps) {
  const { videoId, warningCount, cursor, onJump } = props;
  const reasons = reasonsOf(props);
  const instruction = instructionOf(warningCount);
  const position = Math.max(cursor, 0) + 1;
  const jumpLabel = `Tới cảnh báo ${position}/${warningCount}`;

  return (
    <div className="ch-nb-warn" role="status">
      <p><b>{`Video #${videoId} bị giữ:`}</b> {reasons} {instruction}</p>
      {warningCount > 0 && <button type="button" className="ch-btn" onClick={onJump}>{jumpLabel}</button>}
    </div>
  );
}

/**
 * Thanh dính đáy: ô đồng ý dựng dù còn cảnh báo, liên kết tiến trình và nút Lưu và dựng lại (khoá tới khi tích đồng ý).
 * @param props - Mã video, cờ đồng ý, đang lưu, lỗi và việc đổi cờ đồng ý
 * @returns Thanh lưu
 */
function SaveBar(props: { videoId: number; isAgreed: boolean; pending: boolean; error?: string; onAgree: (isAgreed: boolean) => void }) {
  const { videoId, isAgreed, pending, error, onAgree } = props;
  const label = pending ? HELD_SAVING_LABEL : SAVE_LABEL;

  return (
    <div className="ch-nb-bar">
      <label className="ch-nb-agree">
        <input type="checkbox" name="acceptWarnings" checked={isAgreed} onChange={(event) => onAgree(event.target.checked)} disabled={pending} />
        <span>Tôi đồng ý dựng bản này dù còn cảnh báo vị trí lời mời đăng ký hoặc tuổi người kể.<small>Video vẫn phải qua QC trước khi đăng.</small></span>
      </label>
      {error && <p role="alert" className="ch-nb-error">{error}</p>}
      <Link className="ch-btn" href={`/videos/${videoId}`}>Xem tiến trình</Link>
      <button type="submit" className="ch-cta" disabled={pending || !isAgreed}>{label}</button>
    </div>
  );
}

/**
 * Gửi form mà không dùng `action` của React: React tự reset form sau action, làm ô đồng ý mất dấu trong khi trạng thái vẫn là đã tích.
 * @param event - Sự kiện gửi form
 * @param send - Việc nhận dữ liệu của form
 */
export function submitWithoutReset(event: Pick<FormEvent<HTMLFormElement>, "preventDefault" | "currentTarget">, send: (data: FormData) => void): void {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  send(data);
}

/**
 * Đưa kết quả của lần lưu lên băng thông báo của trang chương.
 * @param saveResult - Kết quả lần lưu gần nhất
 */
function useResultNotice(saveResult: ActionState): void {
  const { setNotice } = useChapterNav();

  useEffect(() => {
    const notice = noticeFromResult(saveResult);
    if (notice) {
      setNotice(notice);
    }
  }, [saveResult, setNotice]);
}

/** The server validates the submitted text again before releasing the video; the save bar is pinned to the bottom of the column.
 * @param props - Source and warning locations
 * @returns Notebook editor inside the form that queues the rebuild
 */
export function HeldChapterEditor({ source, content, issues, invitation, actLabels = [], blockActs = [], holdReason = null }: EditorProps) {
  const [result, submit, pending] = useActionState(retryHeldChapterAction.bind(null, source), {});
  const [isAgreed, setIsAgreed] = useState(false);
  const warningOffset = invitation?.offset ?? null;
  const hasGlobalIssues = issues.length > 0;
  const notebook = useHeldNotebook({ content, warningOffset, blockActs, actLabels, hasGlobalIssues });
  const editedText = notebook.editedCount === 0 ? "Chưa sửa khối nào" : `${notebook.editedCount} khối đã sửa, chưa lưu`;
  const send = (data: FormData) => startTransition(() => submit(data));

  useResultNotice(result);

  return (
    <form id={HELD_EDIT_FORM_ID} onSubmit={(event) => submitWithoutReset(event, send)} aria-busy={pending} className="ch-nb-wrap">
      <WarningBar videoId={source.videoId} issues={issues} invitation={invitation} holdReason={holdReason} warningCount={notebook.warningBlocks.length} cursor={notebook.cursor} onJump={notebook.jumpToWarning} />
      <p className="ch-nb-meta" aria-live="polite">{`${notebook.totalWords} từ · ${notebook.groups.length} hồi · ${editedText}`}</p>
      <input type="hidden" name="content" value={notebook.joined} />
      <NotebookEditor
        blocks={notebook.blocks} originalBlocks={notebook.originalBlocks} blockActs={blockActs} actLabels={actLabels} warningBlocks={notebook.warningBlocks} openActs={notebook.openActs}
        editingIndex={notebook.editingIndex} isLocked={pending} onToggleAct={notebook.toggleAct} onGoToAct={notebook.goToAct} onOpenAll={notebook.openAll} onCloseAll={notebook.closeAll}
        onEdit={notebook.startEdit} onStopEdit={notebook.stopEdit} onChangeBlock={notebook.changeBlock} onMove={notebook.moveEdit}
      />
      <SaveBar videoId={source.videoId} isAgreed={isAgreed} pending={pending} error={result.error} onAgree={setIsAgreed} />
    </form>
  );
}
