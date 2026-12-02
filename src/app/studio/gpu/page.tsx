import Link from "next/link";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { grokCreditUsage, recentActionMinutes, recentKaggleKernels } from "@/lib/crew/gpu-center";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";

const SECONDS_PER_HOUR = 3600;
const GPU_WARNING_RATIO = 0.7;

export default async function GpuCenterPage() {
  await connection();
  const [quota, kernels, actionsMinutes, grokCredits] = await Promise.all([
    fetchKaggleGpuQuota(), recentKaggleKernels(), recentActionMinutes(), grokCreditUsage(),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Đoàn phim" title="GPU Center" />
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="glass rounded-xl p-4">
          <h2 className="font-semibold">Kaggle GPU</h2>
          {quota ? (
            <div className="mt-2 space-y-1 text-sm">
              <p>{(quota.usedSeconds / SECONDS_PER_HOUR).toFixed(1)} / {(quota.totalSeconds / SECONDS_PER_HOUR).toFixed(1)} giờ tuần này</p>
              {quota.usedSeconds / quota.totalSeconds > GPU_WARNING_RATIO && <p role="alert" className="text-danger">Đã dùng trên 70% hạn mức GPU tuần.</p>}
            </div>
          ) : <p className="mt-2 text-sm text-muted">Chưa đọc được hạn mức.</p>}
        </section>
        <section className="glass space-y-2 rounded-xl p-4">
          <h2 className="font-semibold">GitHub Actions</h2>
          <p className="text-sm">{actionsMinutes === null ? "Chưa đọc được số liệu." : `Khoảng ${actionsMinutes} phút chạy trong 7 ngày qua.`}</p>
          <Link href="/usage" className="text-sm text-gold underline">Mức sử dụng Codex, Claude và AI</Link>
        </section>
        <section className="glass space-y-2 rounded-xl p-4">
          <h2 className="font-semibold">Grok Build</h2>
          <p className="text-sm">{grokCredits ? `Đã dùng ${grokCredits.usedPercent.toFixed(1)}% credit của kỳ hiện tại.` : "Chưa đọc được hạn mức Grok."}</p>
          {grokCredits?.resetsAt && <p className="text-xs text-muted">Kết thúc kỳ <time dateTime={grokCredits.resetsAt}>{grokCredits.resetsAt}</time></p>}
        </section>
      </div>
      <section className="glass space-y-3 rounded-xl p-4">
        <h2 className="font-semibold">Kernel gần đây</h2>
        {kernels === null && <p className="text-sm text-muted">Chưa đọc được danh sách kernel.</p>}
        {kernels?.length === 0 && <p className="text-sm text-muted">Chưa có kernel.</p>}
        <ul className="divide-y divide-border">
          {kernels?.map((kernel) => (
            <li key={kernel.ref} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span className="break-all">{kernel.title}</span><span className="text-muted">{kernel.phase ?? "Chưa rõ"}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
