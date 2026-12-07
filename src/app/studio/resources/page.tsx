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
    <section className="max-w-6xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div><h1 className="text-xl font-semibold">Chi phí và hạn mức</h1>
          <p className="text-sm text-muted">Chưa có hóa đơn; lượt gọi và GPU theo dõi riêng.</p></div>
        <Link href="/usage" className="btn-secondary !px-3 !py-1.5 text-xs">Lịch sử sử dụng AI</Link>
      </header>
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
    <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25">
      {providers.map((provider) => (
        <li key={provider.id} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:gap-4">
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
    <section className="min-w-0 grid content-start gap-2 lg:row-span-3 lg:grid-rows-subgrid"><h2 className="text-sm font-semibold">Lượt gọi AI · 7 ngày</h2>
      <p className="text-xs text-muted">Lượt gọi được ghi theo ngày hạn mức tại Los Angeles.</p>
      <MetricChart series={calls} unit="lượt gọi AI" /></section>
    <section className="min-w-0 grid content-start gap-2 lg:row-span-3 lg:grid-rows-subgrid"><h2 className="text-sm font-semibold">GPU Kaggle · 7 ngày (UTC)</h2>
      <p className="text-xs text-muted">Pipeline ước tính thời gian GPU, gồm cả khởi động. Dấu — là ngày chưa ghi nhận.</p>
      <MetricChart series={gpu} unit="phút GPU" /></section>
  </div>;
}
