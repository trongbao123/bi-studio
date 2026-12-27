import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceBackLink } from "@/components/workspace-back-link";

const BACK_ICON_SIZE = 22;

type PageHeaderProps = {
  title: string;
  /** Có thì hiện nút ← quay lại (về trang trước, không có thì về đường dẫn này). Tab gốc không truyền. */
  backHref?: string;
  /** Hành động chính duy nhất của trang, nằm bên phải. */
  action?: ReactNode;
};

/** Thanh đầu trang chuẩn Studio: ← quay lại, tiêu đề 1 dòng (cắt …), tối đa 1 hành động. Điện thoại: hành động xuống dòng riêng để tiêu đề không bị cắt. */
export function PageHeader({ title, backHref, action }: PageHeaderProps) {
  return (
    <header className="flex min-h-12 flex-wrap items-center gap-2 sm:flex-nowrap">
      {backHref && (
        <WorkspaceBackLink fallbackHref={backHref} aria-label="Quay lại" className="icon-btn -ml-2 grid size-11 shrink-0 place-items-center rounded-xl hover:bg-white/[.06]">
          <ArrowLeft size={BACK_ICON_SIZE} aria-hidden="true" />
        </WorkspaceBackLink>
      )}
      <h1 className="display min-w-0 flex-1 truncate text-3xl sm:text-4xl">{title}</h1>
      {action && <div className="flex shrink-0 items-center max-sm:basis-full">{action}</div>}
    </header>
  );
}
