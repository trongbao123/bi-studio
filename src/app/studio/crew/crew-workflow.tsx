import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { FlowStudio } from "@/components/flow/flow-studio";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { viewChannel, visibleChannelFilter } from "@/lib/channel-filter";
import { loadFlowPage } from "@/lib/flow/data";
import { RenderPicker } from "./render-picker";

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
    <RenderPicker choices={choices} selectedId={selected?.id} pathname={pathname} filter={filter} />
    {page ? <div className="flow-dark h-[max(42rem,calc(100dvh-14rem))] overflow-hidden rounded-lg border border-border bg-[#101319]">
      <FlowStudio key={page.data.video.id} {...page} embedded />
    </div> : <div className="space-y-2 rounded-lg border border-border p-5">
      <p>{videoId ? "Không tìm thấy bản dựng trong kênh đang xem." : "Kênh đang xem chưa có bản dựng."}</p>
      <Link href="/studio/tasks#crew-jobs" className="text-sm underline">Lịch sử thực thi</Link>
    </div>}
  </>;
}
