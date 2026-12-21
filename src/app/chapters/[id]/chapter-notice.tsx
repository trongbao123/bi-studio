"use client";

import { X } from "lucide-react";
import { useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { useChapterNav } from "./chapter-nav";

/** Kích thước biểu tượng nút đóng. */
const CLOSE_SIZE = 16;

/**
 * Lỗi của server action đẩy lên dải thông báo; thành công hoặc rỗng thì không.
 * @param result - Kết quả của hành động, có thể vắng.
 * @returns Thông báo lỗi hoặc null.
 */
export function noticeFromResult(result: ActionState | null | undefined): ActionState | null {
  return result?.error ? { error: result.error } : null;
}

/** Đầu vào dải thông báo. */
interface NoticeStripProps {
  /** Kết quả của hành động vừa chạy, null khi không có. */
  notice: ActionState | null;
  /** Đóng thông báo. */
  onDismiss: () => void;
}

/**
 * Dải thông báo bền dưới thanh trên: giữ nguyên khi nút bấm đổi chỗ sau làm mới trang.
 * @param props - Kết quả hành động và hàm đóng.
 * @returns Dải thông báo, hoặc chuỗi rỗng khi không có nội dung.
 */
export function NoticeStrip({ notice, onDismiss }: NoticeStripProps) {
  const text = notice?.error ?? notice?.ok;
  if (!notice || !text) {
    return null;
  }

  const isError = Boolean(notice.error);

  return (
    <div className={`ch-strip ${isError ? "bad" : "run"}`} role={isError ? "alert" : "status"} style={{ margin: 0, borderRadius: 0, borderWidth: "0 0 1px" }}>
      <span className="t2" style={{ flex: 1 }}>{text}</span>
      <button type="button" className="ch-btn icon ghost" aria-label="Đóng thông báo" onClick={onDismiss}><X size={CLOSE_SIZE} aria-hidden="true" /></button>
    </div>
  );
}

/**
 * Dải thông báo nối với điều hướng chung của trang.
 * @returns Dải thông báo.
 */
export function ChapterNoticeBar() {
  const nav = useChapterNav();

  return <NoticeStrip notice={nav.notice} onDismiss={() => nav.setNotice(null)} />;
}

/** Đầu vào form hành động có thông báo bền. */
interface NoticeFormProps {
  /** Hành động đã gắn tham số. */
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  /** Nhãn nút. */
  label: string;
  /** Kiểu nút: chính hoặc phụ. */
  primary: boolean;
}

/**
 * Nút chạy một server action rồi đẩy kết quả lên dải thông báo bền, không giữ thông báo trong chính nút
 * (nút có thể bị thay khi trang làm mới sau khi duyệt hoặc bỏ duyệt).
 * @param props - Hành động, nhãn và kiểu nút.
 * @returns Form một nút.
 */
export function NoticeForm({ action, label, primary }: NoticeFormProps) {
  const nav = useChapterNav();
  const [pending, startTransition] = useTransition();

  const run = () => {
    startTransition(async () => {
      const result = await action({}, new FormData());
      nav.setNotice(result);
    });
  };

  return (
    <button type="button" className={primary ? "btn-primary" : "btn-secondary"} disabled={pending} onClick={run}>
      {pending ? "Đang xử lý…" : label}
    </button>
  );
}
