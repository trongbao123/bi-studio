"use client";

import type { CSSProperties, ReactNode } from "react";
import { useChapterNav } from "./chapter-nav";

/** Đầu vào nút nhảy tới một hồi. */
interface ActJumpButtonProps {
  /** Số hồi cần tới. */
  act: number;
  /** Lớp CSS của nút. */
  className: string;
  /** Nội dung nút. */
  children: ReactNode;
  /** Nhãn cho trình đọc màn hình, mặc định lấy từ nội dung. */
  label?: string;
  /** Gợi ý khi rê chuột. */
  title?: string;
  /** Kiểu nội tuyến, dùng cho độ rộng theo tỷ lệ. */
  style?: CSSProperties;
}

/**
 * Nút chuyển sang chế độ Đọc và nhảy tới đầu một hồi.
 * @param props - Hồi cần tới, lớp CSS, nội dung và nhãn.
 * @returns Nút bấm.
 */
export function ActJumpButton({ act, className, children, label, title, style }: ActJumpButtonProps) {
  const nav = useChapterNav();

  return (
    <button type="button" className={className} aria-label={label} title={title} style={style} onClick={() => nav.jumpToAct(act)}>
      {children}
    </button>
  );
}
