import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const BACK_ICON_SIZE = 22;
/** Khoảng cách nút cố định tới thanh tab đáy (biến do khung ứng dụng đặt; chưa có thì 0). */
const FIXED_ACTION_BOTTOM = "bottom-[calc(var(--tabbar-h,0px)+12px)]";

/** Ô nhập cao ≥48px, chữ 16px để iPhone không tự phóng to. */
export const FIELD_CLASS = "field min-h-12 !text-base";
/** Nút cao ≥48px chữ 16px. */
export const BUTTON_CLASS = "min-h-12 !text-base";

export type ChipTone = "ok" | "warn" | "bad" | "idle" | "run";

const CHIP_CLASS: Record<ChipTone, string> = {
  ok: "chip-ok",
  warn: "chip-warn",
  bad: "chip-bad",
  idle: "chip-idle",
  run: "chip-run",
};

/** Nhãn trạng thái màu + chữ (xanh = ổn, vàng = chờ, đỏ = lỗi, xám = bỏ qua). */
export function Chip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return <span className={`chip ${CHIP_CLASS[tone]} shrink-0 whitespace-nowrap !text-sm`}>{children}</span>;
}

type PageHeaderProps = { title: string; back?: string; action?: ReactNode };

/** Đầu trang: ← quay lại (khi không phải tab gốc), tiêu đề một dòng cắt …, tối đa một hành động chính bên phải. */
export function PageHeader({ title, back, action }: PageHeaderProps) {
  return (
    <header className="flex min-h-12 items-center gap-2">
      {back && (
        <Link href={back} aria-label="Quay lại" className="-ml-2 grid size-12 shrink-0 place-items-center rounded-xl text-muted hover:bg-white/[.05] hover:text-foreground">
          <ChevronLeft size={BACK_ICON_SIZE} aria-hidden="true" />
        </Link>
      )}
      <h1 className="min-w-0 flex-1 truncate text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{title}</h1>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

type SectionProps = { title: string; children: ReactNode; action?: ReactNode };

/** Thẻ section: tiêu đề `text-xl font-bold`, nút phụ bên phải, nội dung bên dưới. */
export function Section({ title, children, action }: SectionProps) {
  return (
    <section aria-label={title} className="glass space-y-3 rounded-2xl p-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 className="min-w-0 text-xl font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Thanh nút chính cố định đáy trên điện thoại (nằm trên thanh tab), trở về dòng thường trên desktop. */
export function FixedAction({ children }: { children: ReactNode }) {
  return (
    <div className={`fixed inset-x-3 ${FIXED_ACTION_BOTTOM} z-20 mx-auto max-w-2xl lg:static lg:inset-auto`}>
      <div className="glass-strong flex items-center gap-2 rounded-2xl p-2">{children}</div>
    </div>
  );
}

/** Khung rỗng/lỗi: một câu rõ ràng + việc nên làm tiếp. */
export function EmptyNote({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="glass space-y-2 rounded-2xl px-5 py-8 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {hint && <p className="text-base text-muted">{hint}</p>}
      {children}
    </div>
  );
}
