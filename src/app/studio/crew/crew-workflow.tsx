import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { FlowStudio } from "@/components/flow/flow-studio";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { viewChannel, visibleChannelFilter } from "@/lib/channel-filter";
import { loadFlowPage } from "@/lib/flow/data";
import { STATUS_LABEL } from "@/lib/flow/video-status";

const MAX_RENDER_CHOICES = 40;

/** Prioritize the selected render, then active work within the visible channel. */
export async function CrewWorkflow({ videoId, search, pathname = "/studio/crew" }: { videoId?: number; search?: string; pathname?: "/studio/crew" | "/studio/workflow" }) {
  const choices = await db().select({ id: videos.id, title: chapters.title, status: videos.status })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(visibleChannelFilter(await viewChannel()))
    .orderBy(sql`case when ${videos.id} = ${videoId ?? null} then 0 when ${videos.status} = 'rendering' then 1 when ${videos.status} = 'queued' then 2 else 3 end`, desc(videos.id))
    .limit(MAX_RENDER_CHOICES);
  const selected = videoId === undefined ? choices[0] : choices.find(choice => choice.id === videoId);
  const page = selected ? await loadFlowPage(selected.id) : null;
  const filter = search ? "&" + new URLSearchParams({ q: search }) : "";
  return <>
    <section aria-label="Chọn bản dựng" className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Chọn bản dựng</h2>
        <Link className="text-sm text-muted underline-offset-4 hover:underline" href="/studio/pipeline">Tất cả bản dựng →</Link>
      </div>
      {choices.length > 0 && <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {choices.slice(0, 3).map(({ id, title, status }) => {
          const active = id === selected?.id;
          const [statusLabel, statusColor] = STATUS_LABEL[status];
          return <Link key={id} href={`${pathname}?video=${id}${filter}`} prefetch={false}
            aria-current={active ? "page" : undefined}
            className={`min-w-0 rounded-lg border px-3.5 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${active ? "border-cyan-400/60 bg-cyan-950/40" : "border-border bg-surface hover:border-zinc-500"}`}>
            <span className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted">#{id}{active && <span className="ml-2 font-sans text-cyan-300">Đang xem</span>}</span>
              <span className={`rounded px-2 py-0.5 text-xs ${statusColor}`}>{statusLabel}</span>
            </span>
            <span className="mt-1.5 block break-words text-sm font-medium leading-snug">{title}</span>
          </Link>;
        })}
      </div>}
      {choices.length > 3 && <details className="rounded-lg border border-border bg-surface">
        <summary className="cursor-pointer px-3.5 py-2 text-sm">Bản dựng khác ({choices.length - 3})</summary>
        <ul className="max-h-64 overflow-auto border-t border-border">
          {choices.slice(3).map(({ id, title, status }) => <li key={id}>
            <Link href={`${pathname}?video=${id}${filter}`} prefetch={false} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3.5 py-2 text-sm hover:bg-white/5 focus-visible:underline">
              <span className="font-mono text-xs text-muted">#{id}</span>
              <span className="min-w-0 flex-1 break-words">{title}</span>
              <span className="text-xs text-muted">{STATUS_LABEL[status][0]}</span>
            </Link>
          </li>)}
        </ul>
      </details>}
    </section>
    {page ? <div className="flow-dark h-[max(42rem,calc(100dvh-14rem))] overflow-hidden rounded-lg border border-border bg-[#101319]">
      <FlowStudio key={page.data.video.id} {...page} embedded />
    </div> : <div className="space-y-2 rounded-lg border border-border p-5">
      <p>{videoId ? "Không tìm thấy bản dựng trong kênh đang xem." : "Kênh đang xem chưa có bản dựng."}</p>
      <Link href="/studio/tasks#crew-jobs" className="text-sm underline">Lịch sử thực thi</Link>
    </div>}
  </>;
}
