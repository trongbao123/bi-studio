import Link from "next/link";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { Suspense } from "react";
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
    {kernels.map((kernel) => <li key={kernel.ref} className="flex justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0 truncate" title={kernel.title}>{kernel.title}</span>{kernel.phase && <span className="shrink-0 text-xs text-muted">{kernel.phase}</span>}
    </li>)}
  </ul>;
}

const loading = <p className="text-sm text-muted" role="status">Đang đọc số liệu…</p>;
const card = "space-y-2 rounded-xl border border-white/10 bg-black/25 p-4";

/** Stream each provider independently of the recorded GPU usage chart. */
export default function GpuCenterPage() {
  return <div className="infrastructure-metrics max-w-6xl space-y-4">
    <header><h1 className="text-xl font-semibold">Hạ tầng GPU</h1><p className="text-sm text-muted">Kaggle GPU, GitHub Actions và Grok Build.</p></header>
    <Suspense fallback={loading}><GpuHistory /></Suspense>
    <div className="grid gap-4 md:grid-cols-3">
      <section className={card}><h2 className="text-sm font-semibold">Kaggle GPU</h2><Suspense fallback={loading}><KaggleCapacity /></Suspense></section>
      <section className={card}><h2 className="text-sm font-semibold">GitHub Actions</h2><Suspense fallback={loading}><ActionTime /></Suspense>
        <Link href="/usage" className="text-xs text-gold hover:underline">Mức sử dụng AI</Link></section>
      <section className={card}><h2 className="text-sm font-semibold">Grok Build</h2><Suspense fallback={loading}><GrokCredits /></Suspense></section>
    </div>
    <section className={card}><h2 className="text-sm font-semibold">Kernel gần đây</h2><Suspense fallback={loading}><KernelList /></Suspense></section>
  </div>;
}
