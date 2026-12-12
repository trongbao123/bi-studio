import type { ReactNode } from "react";

type SectionProps = {
  title: string;
  /** Chip hoặc liên kết nhỏ cạnh tiêu đề. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** Thẻ section chuẩn Studio: kính bo tròn, tiêu đề `text-xl font-bold`, nội dung xếp dọc. */
export function Section({ title, aside, className = "", children }: SectionProps) {
  return (
    <section aria-label={title} className={`glass space-y-3 rounded-2xl p-4 ${className}`}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
