"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { noticeFromResult } from "./chapter-notice";
import { useChapterNav } from "./chapter-nav";
import { retryHeldChapterAction } from "@/app/actions";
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
}

/**
 * Băng cảnh báo lý do bị giữ kèm nút nhảy tới từng khối cảnh báo.
 * @param props - Mã video, các cảnh báo, số khối cảnh báo, vị trí đã nhảy tới và việc nhảy
 * @returns Băng một dải viền trái
 */
function WarningBar(props: { videoId: number; issues: string[]; invitation?: EditorProps["invitation"]; warningCount: number; cursor: number; onJump: () => void }) {
  const { videoId, issues, invitation, warningCount, cursor, onJump } = props;
  const invitationText = invitation ? `Lời mời “${invitation.text}” đặt ở ${invitation.position}% truyện.` : "";
  const position = Math.max(cursor, 0) + 1;
  const jumpLabel = `Tới cảnh báo ${position}/${warningCount}`;

  return (
    <div className="ch-nb-warn" role="status">
      <p><b>{`Video #${videoId} bị giữ:`}</b> {issues.join(" ")} {invitationText} Sửa các khối có vạch đỏ rồi bấm Lưu và dựng lại.</p>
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

/** The server validates the submitted text again before releasing the video; the save bar is pinned to the bottom of the column.
 * @param props - Source and warning locations
 * @returns Notebook editor inside the form that queues the rebuild
 */
export function HeldChapterEditor({ source, content, issues, invitation, actLabels = [], blockActs = [] }: EditorProps) {
  const [result, submit, pending] = useActionState(retryHeldChapterAction.bind(null, source), {});
  const [isAgreed, setIsAgreed] = useState(false);
  const warningOffset = invitation?.offset ?? null;
  const hasGlobalIssues = issues.length > 0;
  const notebook = useHeldNotebook({ content, warningOffset, blockActs, actLabels, hasGlobalIssues });
  const { setNotice } = useChapterNav();
  const editedText = notebook.editedCount === 0 ? "Chưa sửa khối nào" : `${notebook.editedCount} khối đã sửa, chưa lưu`;

  useEffect(() => {
    const notice = noticeFromResult(result);
    if (notice) {
      setNotice(notice);
    }
  }, [result, setNotice]);

  return (
    <form id={HELD_EDIT_FORM_ID} action={submit} aria-busy={pending} className="ch-nb-wrap">
      <WarningBar videoId={source.videoId} issues={issues} invitation={invitation} warningCount={notebook.warningBlocks.length} cursor={notebook.cursor} onJump={notebook.jumpToWarning} />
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
