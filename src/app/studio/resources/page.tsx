import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MetricChart } from "@/components/crew/metric-chart";
import { readMetricSeries } from "@/lib/studio/metric-series";
import { cachedLimits } from "@/lib/cached";
import { LIMIT_SOURCE_TEXT, quotaBalance } from "@/lib/limits";

/** Tổng hợp hạn mức theo nguồn bằng chứng của từng nhà cung cấp. */
export default function StudioResourcesPage() {
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Chi phí và hạn mức</h1>
      <p className="text-sm text-muted">Studio chưa có dữ liệu hóa đơn. Số lượt gọi và thời gian GPU được theo dõi riêng.</p>
      <nav className="flex gap-3 text-sm"><Link href="/usage" className="btn-secondary">Lịch sử sử dụng AI</Link><Link href="/studio/gpu" className="btn-secondary">Hạ tầng GPU</Link></nav>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải hạn mức…</p>}>
        <ResourceOverview />
      </Suspense>
    </section>
  );
}

async function ResourceOverview() {
  await connection();
  return <>
    <Suspense fallback={<p role="status">Đang tải biểu đồ sử dụng…</p>}><ResourceCharts /></Suspense>
    <Suspense fallback={<p role="status">Đang tải hạn mức…</p>}><ProviderQuotaList /></Suspense>
  </>;
}

async function ProviderQuotaList() {
  const providers = await cachedLimits();

  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {providers.map((provider) => (
        <li key={provider.id} className="grid gap-2 p-3 text-sm sm:grid-cols-[1fr_2fr]">
          <div><strong>{provider.name}</strong><span className="block text-xs text-muted">{LIMIT_SOURCE_TEXT[provider.source]}</span></div>
          <div>{provider.source === "api" || provider.source === "measured" ? provider.windows.map((window) => (
            <p key={window.label}>{window.label} · {quotaBalance(provider.source, window) ?? "Chưa đo được phần còn lại"}</p>
          )) : <p className="text-muted">Chưa có hạn mức còn lại đã xác minh</p>}
          {provider.note && <p className="text-xs text-muted">{provider.note}</p>}
          {provider.asOf && <time className="text-xs text-muted" dateTime={provider.asOf}>{new Date(provider.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>}</div>
        </li>
      ))}
    </ul>
  );
}

async function ResourceCharts() {
  const [calls, gpu] = await Promise.all([readMetricSeries("aiCalls"), readMetricSeries("gpuMinutes")]);
  return <div className="grid min-w-0 gap-4 lg:grid-cols-2">
    <section className="min-w-0 grid content-start gap-2 lg:row-span-3 lg:grid-rows-subgrid"><h2 className="font-semibold">Lượt gọi AI · 7 ngày</h2>
      <p className="text-xs text-muted">Lượt gọi được ghi theo ngày hạn mức tại Los Angeles.</p>
      <MetricChart series={calls} unit="lượt gọi AI" /></section>
    <section className="min-w-0 grid content-start gap-2 lg:row-span-3 lg:grid-rows-subgrid"><h2 className="font-semibold">GPU Kaggle · 7 ngày (UTC)</h2>
      <p className="text-xs text-muted">Pipeline ước tính thời gian GPU, gồm cả khởi động. Dấu — là ngày chưa ghi nhận.</p>
      <MetricChart series={gpu} unit="phút GPU" /></section>
  </div>;
}
