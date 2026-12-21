"use client";

import { ActionForm } from "@/components/action-form";
import { noticeFromResult } from "./chapter-notice";
import { useChapterNav } from "./chapter-nav";
import type { ActionState } from "@/app/actions";
import { ChapterDraftField } from "@/lib/story/enums/ChapterDraftField.enum";

/** Số dòng của ô dàn ý. */
const OUTLINE_ROWS = 6;

/** Số dòng của ô nội dung. */
const CONTENT_ROWS = 14;

/** Đầu vào form sửa chữ. */
interface ChapterEditFormProps {
  /** Lưu chương, đã gắn mã chương. */
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  /** Tiêu đề hiện tại. */
  title: string;
  /** Dàn ý hiện tại. */
  outline: string;
  /** Nội dung hiện tại. */
  content: string;
  /** Tóm tắt dùng làm trí nhớ cho AI, rỗng khi chưa có. */
  summary: string;
  /** Hàm đóng form sau khi bấm Hủy. */
  onCancel: () => void;
}

/**
 * Form sửa chữ của chương chưa duyệt: tiêu đề, dàn ý, nội dung, lưu qua saveChapterAction.
 * @param props - Giá trị hiện tại, hành động lưu và hàm hủy.
 * @returns Form sửa chương.
 */
export function ChapterEditForm({ action, title, outline, content, summary, onCancel }: ChapterEditFormProps) {
  const nav = useChapterNav();
  const saveWithNotice = async (state: ActionState, form: FormData): Promise<ActionState> => {
    const saved = await action(state, form);
    const notice = noticeFromResult(saved);
    if (notice) {
      nav.setNotice(notice);
    }

    return saved;
  };

  return (
    <div className="ch-page">
      <ActionForm action={saveWithNotice} submitLabel="Lưu chỉnh sửa" variant="secondary" className="ch-edit">
        <div>
          <label className="label" htmlFor={ChapterDraftField.Title}>Tiêu đề</label>
          <input id={ChapterDraftField.Title} name={ChapterDraftField.Title} type="text" className="field" defaultValue={title} />
        </div>
        <div>
          <label className="label" htmlFor={ChapterDraftField.Outline}>Dàn ý</label>
          <textarea id={ChapterDraftField.Outline} name={ChapterDraftField.Outline} rows={OUTLINE_ROWS} className="field" defaultValue={outline} />
        </div>
        <div>
          <label className="label" htmlFor={ChapterDraftField.Content}>Nội dung</label>
          <textarea id={ChapterDraftField.Content} name={ChapterDraftField.Content} rows={CONTENT_ROWS} className="field" defaultValue={content} placeholder="Chưa viết — bấm “Viết chương”." />
        </div>
        {summary && <p className="t3"><b style={{ color: "var(--foreground)" }}>Tóm tắt (AI dùng làm trí nhớ): </b>{summary}</p>}
      </ActionForm>
      <button type="button" className="ch-btn ghost" onClick={onCancel} style={{ marginTop: "var(--ch-s2)" }}>Hủy</button>
    </div>
  );
}
