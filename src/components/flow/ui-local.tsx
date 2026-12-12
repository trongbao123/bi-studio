import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const BACK_ICON_SIZE = 22;

type PageHeaderProps = {
  title: string;
  /** Đường dẫn của trang cha; có thì hiện nút ← quay lại. */
  back?: string;
  /** Hành động chính duy nhất của trang (bên phải). */
  action?: ReactNode;
};

/** Thanh đầu trang theo chuẩn Studio: ← quay lại, tiêu đề 1 dòng (cắt …), tối đa một hành động chính. */
export function PageHeader({ title, back, action }: PageHeaderProps) {
  return (
    <header className="flex min-h-12 items-center gap-2">
      {back && (
        <Link href={back} aria-label="Quay lại" className="icon-btn -ml-2 grid !size-12 shrink-0 place-items-center rounded-full text-muted hover:text-foreground">
          <ArrowLeft size={BACK_ICON_SIZE} aria-hidden="true" />
        </Link>
      )}
      <h1 className="min-w-0 flex-1 truncate text-2xl font-bold" title={title}>{title}</h1>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

type SectionProps = { title: string; children: ReactNode; action?: ReactNode };

/** Thẻ section: tiêu đề `text-xl font-bold`, nội dung bên dưới. */
export function Section({ title, children, action }: SectionProps) {
  return (
    <section className="glass min-w-0 space-y-3 rounded-2xl p-4">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export type ChipTone = "ok" | "run" | "wait" | "bad" | "idle";

const CHIP_CLASS: Record<ChipTone, string> = { ok: "chip-ok", run: "chip-run", wait: "chip-warn", bad: "chip-bad", idle: "chip-idle" };

/** Chip trạng thái: màu theo mức độ + chữ (không bao giờ chỉ có màu). */
export function Chip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return <span className={`chip ${CHIP_CLASS[tone]} !text-sm`}>{children}</span>;
}
