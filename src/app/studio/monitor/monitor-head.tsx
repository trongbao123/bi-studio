import type { ReactNode } from "react";

/**
 * Tiêu đề trang và giờ đọc.
 * @param props - giờ đọc và nút làm mới
 * @returns phần đầu trang
 */
export function MonitorHead({ stamp, children }: Readonly<{ stamp: string; children?: ReactNode }>) {
  return <header className="mon-head"><h1 className="mon-disp">Tình trạng</h1><span>{stamp}</span>{children}</header>;
}
