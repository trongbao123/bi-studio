"use client";

export default function CrewReadError({ reset }: { reset: () => void }) {
  return <section role="alert" className="rounded-md border border-border p-4">
    <h2 className="font-semibold">Không tải được dữ liệu nhân sự</h2>
    <button type="button" className="btn-secondary mt-3" onClick={reset}>Thử kết nối lại</button>
  </section>;
}
