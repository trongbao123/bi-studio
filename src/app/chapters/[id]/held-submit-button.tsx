"use client";

import { useEffect, useState } from "react";
import { ChapterStageView } from "@/lib/story/enums/ChapterStageView.enum";
import { useChapterNav } from "./chapter-nav";
import { HELD_EDIT_FORM_ID, HELD_PENDING_EVENT, HELD_SAVING_LABEL } from "@/lib/story/constants/chapter-page.constant";

/** Đầu vào nút lưu kịch bản Held. */
interface HeldSubmitButtonProps {
  /** Nhãn khi chưa gửi. */
  label: string;
}

/**
 * Nút chính của chương Held đặt ở thanh trên: gửi form sửa kịch bản qua thuộc tính `form` và tắt khi form đang lưu.
 * @param props - Nhãn nút.
 * @returns Nút gửi form `edit-held`.
 */
export function HeldSubmitButton({ label }: HeldSubmitButtonProps) {
  const [pending, setPending] = useState(false);
  const nav = useChapterNav();

  useEffect(() => {
    const onPending = (event: Event) => {
      if (event instanceof CustomEvent) {
        setPending(Boolean(event.detail));
      }
    };
    window.addEventListener(HELD_PENDING_EVENT, onPending);

    return () => window.removeEventListener(HELD_PENDING_EVENT, onPending);
  }, []);

  return (
    <button type="submit" form={HELD_EDIT_FORM_ID} disabled={pending} className="btn-primary ch-cta" onClick={() => nav.setView(ChapterStageView.Read)}>
      {pending ? HELD_SAVING_LABEL : label}
    </button>
  );
}
