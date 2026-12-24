"use client";

import { useEffect } from "react";
import { MonitorHead } from "./monitor-head";
import "./monitor.css";

const GITHUB_ACTIONS_URL = "https://github.com/trongbao123/bi-studio/actions";

/**
 * Trang không đọc được dữ liệu: không đoán là ổn, nói rõ máy dựng không bị ảnh hưởng.
 * @param props - lỗi và hàm đọc lại của Next
 * @returns khối báo lỗi
 */
export default function MonitorError({ error, retry }: Readonly<{ error: unknown; retry: () => void }>) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mon">
      <MonitorHead stamp="Mất kết nối" />
      <section className="mon-verdict" data-tone="unknown" role="alert">
        <div>
          <h2 className="mon-disp">Chưa biết máy có ổn không.</h2>
          <p>Trang không đọc được dữ liệu. Việc dựng video chạy trên máy GitHub nên không bị dừng vì lỗi này.</p>
        </div>
        <div className="mon-acts">
          <button type="button" className="mon-btn mon-primary" onClick={() => retry()}>Thử đọc lại</button>
          <a className="mon-btn" href={GITHUB_ACTIONS_URL} target="_blank" rel="noreferrer">Mở GitHub xem máy</a>
        </div>
      </section>
    </div>
  );
}
