import Link from "next/link";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { GpuUsageView } from "@/components/crew/gpu-usage-view";
import { grokCreditUsage, recentActionMinutes, recentKaggleKernels } from "@/lib/crew/gpu-center";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { readMetricSeries } from "@/lib/studio/metric-series";

const SECONDS_PER_HOUR = 3600;
const GPU_WARNING_RATIO = 0.7;

async function GpuHistory() {
  await connection();
  return <GpuUsageView series={await readMetricSeries("gpuMinutes")} />;
}

async function KaggleCapacity() {
  "use cache";
  cacheLife("minutes");
  const quota = await fetchKaggleGpuQuota();
  if (!quota) return <p className="text-sm text-muted">Chưa đọc được hạn mức.</p>;
  return <div className="space-y-2">
    <p className="text-sm">{(quota.usedSeconds / SECONDS_PER_HOUR).toFixed(1)} / {(quota.totalSeconds / SECONDS_PER_HOUR).toFixed(1)} giờ tuần này</p>
    <progress value={quota.usedSeconds} max={quota.totalSeconds} aria-label="Thời gian GPU Kaggle đã dùng" className="h-2 w-full accent-cyan-400" />
    {quota.usedSeconds / quota.totalSeconds > GPU_WARNING_RATIO && <p role="alert" className="text-sm text-danger">Đã dùng trên 70% hạn mức GPU tuần.</p>}
  </div>;
}

async function ActionTime() {
  "use cache";
  cacheLife("minutes");
  const minutes = await recentActionMinutes();
  return <p className="text-sm">{minutes === null ? "Chưa đọc được số liệu." : `Khoảng ${minutes} phút chạy trong 7 ngày qua.`}</p>;
}

async function GrokCredits() {
  "use cache";
  cacheLife("minutes");
  const credits = await grokCreditUsage();
  if (!credits) return <p className="text-sm text-muted">Chưa đọc được hạn mức Grok.</p>;
  return <>
    <p className="text-sm">Đã dùng {credits.usedPercent.toFixed(1)}% credit của kỳ hiện tại.</p>
    <progress aria-label="Credit Grok đã dùng" value={credits.usedPercent} max={100} className="h-2 w-full accent-violet-400" />
    {credits.resetsAt && <p className="text-xs text-muted">Kết thúc kỳ <time dateTime={credits.resetsAt}>{credits.resetsAt}</time></p>}
  </>;
}

async function KernelList() {
  "use cache";
  cacheLife("minutes");
  const kernels = await recentKaggleKernels();
  if (!kernels) return <p className="text-sm text-muted">Chưa đọc được danh sách kernel.</p>;
  if (!kernels.length) return <p className="text-sm text-muted">Chưa có kernel.</p>;
  return <ul className="divide-y divide-border">
    {kernels.map((kernel) => <li key={kernel.ref} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
      <span className="break-all">{kernel.title}</span><span className="text-muted">{kernel.phase ?? "Chưa rõ"}</span>
    </li>)}
  </ul>;
}

const loading = <p className="text-sm text-muted" role="status">Đang đọc số liệu…</p>;
const card = "space-y-3 rounded-lg border border-border bg-surface-2 p-4";

/** Stream each provider independently of the recorded GPU usage chart. */
export default function GpuCenterPage() {
  return <div className="infrastructure-metrics">
    <PageHeader title="Hạ tầng" description="Kaggle GPU · GitHub Actions · Grok Build" />
    <Suspense fallback={loading}><GpuHistory /></Suspense>
    <div className="grid gap-3 md:grid-cols-3">
      <section className={card}><h2 className="font-semibold">Kaggle GPU</h2><Suspense fallback={loading}><KaggleCapacity /></Suspense></section>
      <section className={card}><h2 className="font-semibold">GitHub Actions</h2><Suspense fallback={loading}><ActionTime /></Suspense>
        <Link href="/usage" className="text-xs text-accent-2 underline">Mức sử dụng AI</Link></section>
      <section className={card}><h2 className="font-semibold">Grok Build</h2><Suspense fallback={loading}><GrokCredits /></Suspense></section>
    </div>
    <section className={card}><h2 className="font-semibold">Kernel gần đây</h2><Suspense fallback={loading}><KernelList /></Suspense></section>
  </div>;
}
