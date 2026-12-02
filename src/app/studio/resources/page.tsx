import Link from "next/link";
import { connection } from "next/server";
import { cachedLimits } from "@/lib/cached";
import { LIMIT_SOURCE_TEXT, type LimitWindow } from "@/lib/limits";

function remainingQuotaLabel(window: LimitWindow) {
  if (window.total !== null && window.used !== null) {
    return `Còn ${Math.max(0, window.total - window.used).toLocaleString("vi-VN")} ${window.unit}`;
  }
  if (window.percent !== null) return `Đã dùng ${window.percent}%`;
  return "Chưa đo được phần còn lại";
}

/** Tổng hợp hạn mức theo nguồn bằng chứng của từng nhà cung cấp. */
export default async function StudioResourcesPage() {
  await connection();
  const providers = await cachedLimits();
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Chi phí và hạn mức</h1>
      <p className="text-sm text-muted">Studio chưa có dữ liệu hóa đơn. Số lượt gọi và thời gian GPU được theo dõi riêng.</p>
      <nav className="flex gap-3 text-sm"><Link href="/usage" className="btn-secondary">Lịch sử sử dụng AI</Link><Link href="/studio/gpu" className="btn-secondary">Hạ tầng GPU</Link></nav>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {providers.map((provider) => (
          <li key={provider.id} className="grid gap-2 p-3 text-sm sm:grid-cols-[1fr_2fr]">
            <div><strong>{provider.name}</strong><span className="block text-xs text-muted">{LIMIT_SOURCE_TEXT[provider.source]}</span></div>
            <div>{provider.source === "api" || provider.source === "measured" ? provider.windows.map((window) => (
              <p key={window.label}>{window.label} · {remainingQuotaLabel(window)}</p>
            )) : <p className="text-muted">Chưa có hạn mức còn lại đã xác minh</p>}
            {provider.note && <p className="text-xs text-muted">{provider.note}</p>}
            {provider.asOf && <time className="text-xs text-muted" dateTime={provider.asOf}>{new Date(provider.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
