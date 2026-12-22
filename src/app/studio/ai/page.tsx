import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AiJobsTable } from "@/components/crew/ai-jobs-table";
import { buildAiJobsView } from "@/components/crew/ai-jobs-model";
import { TeamTabs } from "@/components/crew/team-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { loadJobOverrides } from "@/lib/ai/job-routing";
import { readChapterWriteUsage } from "@/lib/ai/chapter-write-quota";
import { loadJobUsage } from "@/lib/ai/job-usage-query";

/** Tiêu đề tab trình duyệt. */
export const metadata: Metadata = { title: "Chuỗi AI theo việc" };

const WINDOW_DAYS = [7, 30] as const;
const DEFAULT_DAYS = 7;

const parseDays = (value: string | string[] | undefined): number => {
  const days = Number(Array.isArray(value) ? value[0] : value);
  return (WINDOW_DAYS as readonly number[]).includes(days) ? days : DEFAULT_DAYS;
};

/** Chuỗi AI từng việc (đúng chuỗi router chạy thật) kèm lượt gọi, token, chi phí quy đổi, GPU và thời gian theo ngày. */
export default function StudioAiPage({ searchParams }: PageProps<"/studio/ai">) {
  return (
    <section className="page-wrap min-w-0 space-y-4">
      <TeamTabs />
      <PageHeader title="Chuỗi AI theo việc" />
      <p className="text-base text-muted">Mỗi việc có chuỗi AI riêng: thử từ trái sang phải, hết lượt thì sang AI kế. Sửa chuỗi ở cột cuối; bảng này đọc đúng chuỗi mà pipeline đang chạy.</p>
      <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải chuỗi AI và thống kê…</p>}>
        <JobsBoard searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function JobsBoard({ searchParams }: Pick<PageProps<"/studio/ai">, "searchParams">) {
  await connection();
  const days = parseDays((await searchParams).days);
  const [overrides, usage, writes] = await Promise.all([loadJobOverrides(true), loadJobUsage(days), readChapterWriteUsage()]);
  const view = buildAiJobsView({ overrides, usage: usage.summary });

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Khoảng ngày thống kê" className="flex gap-2">
          {WINDOW_DAYS.map((window) => (
            <Link key={window} href={`/studio/ai?days=${window}`} aria-current={window === days ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-base ${window === days ? "border-indigo-300/30 bg-indigo-400/15 text-white" : "border-white/10 text-zinc-300 hover:bg-white/5"}`}>{window} ngày</Link>
          ))}
        </nav>
        <p className="text-base text-muted">{view.totals.calls} lượt · {view.totals.failures} lỗi · {view.totals.quotaHits} lần chạm giới hạn gói</p>
      </div>
      {!usage.ok && <p role="alert" className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-base text-amber-200">Chưa đọc được thống kê (kiểm tra kết nối cơ sở dữ liệu). Chuỗi AI bên dưới vẫn đúng.</p>}
      {usage.ok && !view.hasUsage && <p className="text-base text-muted">Chưa có lượt gọi nào trong {days} ngày qua — số liệu sẽ xuất hiện sau lần chạy kế tiếp.</p>}
      <p className="rounded-lg border border-white/10 px-3 py-2 text-base text-zinc-300">
        {writes.readable ? <>Lượt viết chương hôm nay: <strong className="text-white">{writes.used}/{writes.limit}</strong></> : "Chưa đọc được số lượt viết chương hôm nay."}
      </p>
      <AiJobsTable view={view} />
      <ul className="space-y-1 text-sm text-muted">{view.notes.map((note) => <li key={note}>{note}</li>)}</ul>
    </div>
  );
}
