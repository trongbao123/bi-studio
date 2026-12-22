import type { ReactNode } from "react";
import "./agents.css";

/**
 * Khung chung của Đội AI, Theo dõi AI và trang chuỗi AI: nạp bảng kiểu và đặt phạm vi token.
 * @param props - nội dung trang con
 * @param props.children - trang con
 * @returns khung bao quanh trang con
 */
export default function AgentsLayout({ children }: { children: ReactNode }) {
  return <div className="ag-root page-wrap">{children}</div>;
}
