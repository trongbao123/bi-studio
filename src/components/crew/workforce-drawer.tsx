"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** Giữ danh sách phía dưới và dùng hộp thoại gốc để quản lý focus. */
export function WorkforceDrawer({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const drawer = dialog.current;
    if (!drawer?.open) drawer?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    router.replace("/studio/crew", { scroll: false });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="workforce-drawer-title"
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[38rem] border-l border-border overflow-visible bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/65"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-4">
          <h2 id="workforce-drawer-title" className="text-xl font-semibold">{title}</h2>
          <button type="button" onClick={dismiss} aria-label="Đóng hồ sơ vai" className="btn-secondary !p-2">
            <X className="size-[18px]" aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </dialog>
  );
}
