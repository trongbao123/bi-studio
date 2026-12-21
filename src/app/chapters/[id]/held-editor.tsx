"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { noticeFromResult } from "./chapter-notice";
import { useChapterNav } from "./chapter-nav";
import { retryHeldChapterAction } from "@/app/actions";
import { HELD_EDIT_FORM_ID, HELD_PENDING_EVENT } from "@/lib/story/constants/chapter-page.constant";

/** Initial height of the script field in lines. */
const EDITOR_ROWS = 14;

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
}

/** The server validates the submitted text again before releasing the video; the submit button lives in the top bar.
 * @param props - Source and warning locations
 * @returns Editor whose form is submitted by the button in the top bar
 */
export function HeldChapterEditor({ source, content, issues, invitation }: EditorProps) {
  const [result, submit, pending] = useActionState(retryHeldChapterAction.bind(null, source), {});
  const [draft, setDraft] = useState(content);
  const editor = useRef<HTMLTextAreaElement>(null);
  const nav = useChapterNav();
  const { setNotice } = nav;

  useEffect(() => {
    const notice = noticeFromResult(result);
    if (notice) {
      setNotice(notice);
    }
  }, [result, setNotice]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent<boolean>(HELD_PENDING_EVENT, { detail: pending }));
  }, [pending]);

  function focusInvitation() {
    const field = editor.current;
    if (!field || !invitation) return;

    const index = invitation.offset;
    const center = field.scrollHeight * index / field.value.length - field.clientHeight / 2;

    field.focus();
    field.setSelectionRange(index, index + invitation.text.length);
    field.scrollTop = Math.max(0, center);
  }

  return (
    <form id={HELD_EDIT_FORM_ID} action={submit} aria-busy={pending} className="glass scroll-mt-20 space-y-4 rounded-2xl p-4">
      <label htmlFor="held-content" className="block text-lg font-bold">Sửa kịch bản · Video #{source.videoId}</label>
      {draft === content && issues.map(issue => <p key={issue} className="text-sm text-amber-200">{issue}</p>)}
      {invitation && draft === content && (
        <button type="button" onClick={focusInvitation} className="btn-secondary min-h-11 text-left">
          Tìm “{invitation.text}” ở {invitation.position}% truyện
        </button>
      )}
      <textarea ref={editor} id="held-content" name="content" value={draft} onChange={event => setDraft(event.target.value)} required readOnly={pending}
        className="field min-h-80 w-full font-serif !text-[17px] leading-relaxed" rows={EDITOR_ROWS} />
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" name="acceptWarnings" className="mt-0.5 size-5 shrink-0" disabled={pending} />
        Tôi đồng ý dựng bản này dù còn cảnh báo vị trí lời mời đăng ký hoặc tuổi người kể. Video vẫn phải qua QC.
      </label>
      {result.error && <p role="alert" className="text-sm text-rose-200">{result.error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Link className="btn-secondary min-h-12" href={`/videos/${source.videoId}`}>Xem tiến trình</Link>
      </div>
    </form>
  );
}
