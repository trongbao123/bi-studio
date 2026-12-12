"use client";

export default function CrewReadError({ reset }: { reset: () => void }) {
  return <section role="alert" className="glass rounded-2xl p-4">
    <h2 className="text-xl font-bold">Không tải được dữ liệu nhân sự</h2>
    <p className="mt-1 text-base text-muted">Có thể mạng chập chờn. Bấm thử lại; nếu vẫn lỗi, quay lại sau ít phút.</p>
    <button type="button" className="btn-secondary mt-3 min-h-12" onClick={reset}>Thử kết nối lại</button>
  </section>;
}
