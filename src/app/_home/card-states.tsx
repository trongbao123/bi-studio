import Link from "next/link";
import type { ReactNode } from "react";
import { PERCENT_FULL } from "@/lib/home/constants/home.constant";
import { HOME_HREF, RELOAD_LABEL } from "./constants/home-view.constant";

/** Dữ liệu khung thẻ chung. */
export interface CardFrameProps {
  /** Tên thẻ cho trình đọc màn hình. */
  label: string;
  /** Tiêu đề hiện trên thẻ. */
  title: string;
  /** Biểu tượng cạnh tiêu đề. */
  icon: ReactNode;
  /** Liên kết "Xem hết" bên phải tiêu đề; có thể bỏ. */
  action?: ReactNode;
  /** Vai trò ARIA đặc biệt, vd "alert" cho thẻ lỗi. */
  role?: "alert";
  /** Đang tải. */
  isBusy?: boolean;
  /** Class thêm vào thẻ. */
  className?: string;
  /** Nội dung thẻ. */
  children: ReactNode;
}

/**
 * Khung thẻ chung: tiêu đề kèm biểu tượng, hành động bên phải và nội dung.
 * @param props - nhãn, tiêu đề, biểu tượng, hành động và nội dung
 * @returns thẻ
 */
export function CardFrame({ label, title, icon, action, role, isBusy, className, children }: CardFrameProps) {
  return (
    <section className={`ui-card ${className ?? ""}`.trim()} aria-label={label} role={role} aria-busy={isBusy}>
      <header className="ui-card-head">
        <h2><span className="ui-hi" aria-hidden="true">{icon}</span><span className="ui-clamp1">{title}</span></h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/**
 * Nội dung trạng thái lỗi của một thẻ: câu báo và nút Tải lại.
 * @param props - tiêu đề lỗi và mô tả ngắn
 * @returns khối lỗi
 */
export function ErrorBody({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="ui-state ui-state-err">
      <p className="ui-b">{title}</p>
      <p className="ui-t4">{hint}</p>
      <Link href={HOME_HREF} prefetch={false} className="ui-ghost">{RELOAD_LABEL}</Link>
    </div>
  );
}

/**
 * Nội dung trạng thái rỗng của một thẻ.
 * @param props - tiêu đề, mô tả và nút tuỳ chọn
 * @returns khối rỗng
 */
export function EmptyBody({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="ui-state">
      <p className="ui-b">{title}</p>
      <p className="ui-t4">{hint}</p>
      {children}
    </div>
  );
}

/** Dữ liệu thanh tiến độ. */
export interface ProgressBarProps {
  /** Phần trăm 0–100. */
  percent: number;
  /** Màu thanh: run, ok, warn hoặc accent. */
  tone: string;
  /** Tên thanh cho trình đọc màn hình. */
  label?: string;
}

/**
 * Thanh tiến độ có role progressbar.
 * @param props - phần trăm, màu và nhãn
 * @returns thanh tiến độ
 */
export function ProgressBar({ percent, tone, label }: ProgressBarProps) {
  return (
    <span className="ui-bar" data-tone={tone} role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={PERCENT_FULL}>
      <i style={{ width: `${percent}%` }} />
    </span>
  );
}
