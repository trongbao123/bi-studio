"use client";

import { useEffect } from "react";
import "./videos.css";

/**
 * Trang Video tải lỗi: nói rõ video không mất và cho tải lại.
 * @param props - lỗi và hàm tải lại của Next
 * @returns khối báo lỗi
 */
export default function VideosError({ error, retry }: Readonly<{ error: unknown; retry: () => void }>) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="vhub">
      <section className="vh-sec vh-void" role="alert">
        <h1 className="vh-disp">Chưa tải được danh sách video</h1>
        <p className="vh-muted">Video của bạn không mất, chỉ là trang chưa đọc được dữ liệu.</p>
        <button type="button" onClick={() => retry()} className="vh-btn">Tải lại</button>
      </section>
    </div>
  );
}
