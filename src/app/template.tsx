import type { ReactNode } from "react";

/** Template mount lại mỗi lần chuyển trang → hiệu ứng vào trang chạy lại (CSS thuần, chỉ opacity/transform). */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
