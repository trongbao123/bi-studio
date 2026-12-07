import type { ReactNode } from "react";

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Bản gọn: h1 nhỏ, không nhãn, mô tả 1 dòng. Trang có thanh tab SectionTabs tự gọn qua CSS (data-compact). */
  compact?: boolean;
};

/** Đầu trang thống nhất: nhãn nhỏ + tiêu đề lớn gradient + mô tả bằng lời thường + nút hành động chính (nếu có). */
export function PageHeader({ eyebrow, title, description, actions, compact }: PageHeaderProps) {
  return (
    <header data-compact={compact ? "" : undefined} className="page-heading flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="page-heading-text max-w-2xl">
        {eyebrow && <p className="eyebrow reveal">{eyebrow}</p>}
        <h1 className="display reveal mt-2 text-4xl sm:text-5xl lg:text-6xl" style={{ "--i": 1 } as React.CSSProperties}>
          {title}
        </h1>
        {description && (
          <p className="reveal mt-3 text-sm leading-relaxed text-muted sm:text-base" style={{ "--i": 2 } as React.CSSProperties}>
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}
