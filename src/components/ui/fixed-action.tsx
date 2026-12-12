import type { ReactNode } from "react";

/** Thanh nút chính cố định đáy trên điện thoại, nằm trên thanh tab (`--tabbar-h`); từ lg trở lên về dòng thường. */
export function FixedAction({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-3 bottom-[calc(var(--tabbar-h)+0.75rem)] z-20 mx-auto max-w-2xl lg:static lg:inset-auto">
      <div className="glass-strong flex items-center gap-2 rounded-2xl p-2">{children}</div>
    </div>
  );
}
