import type { ReactNode } from "react";

type EmptyNoteProps = { title: string; hint?: string; children?: ReactNode };

/** Khung rỗng/lỗi: một câu rõ ràng + việc nên làm tiếp. */
export function EmptyNote({ title, hint, children }: EmptyNoteProps) {
  return (
    <div className="glass space-y-2 rounded-2xl px-5 py-8 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {hint && <p className="text-base text-muted">{hint}</p>}
      {children}
    </div>
  );
}
