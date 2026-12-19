import { PageHeader } from "@/components/ui/page-header";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { Swimlane } from "@/components/crew/swimlane";
import { FlowSkeleton } from "@/components/skeletons";
import { parseId } from "@/lib/params";
import { loadVideoDetail } from "./load-video-detail";
import { VideoAdvanced } from "./video-advanced";
import { VideoOverview } from "./video-overview";

export default function VideoFlowPage({ params, searchParams }: PageProps<"/videos/[id]">) {
  return (
    <Suspense fallback={<FlowSkeleton />}>
      <VideoView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function VideoView({ params, searchParams }: Pick<PageProps<"/videos/[id]">, "params" | "searchParams">) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  if (tab === "crew") return <VideoCrew id={parseId(id)} />;

  return <VideoTab id={parseId(id)} isAdvanced={tab === "advanced"} />;
}

/**
 * Mở tab Tổng quan hoặc Nâng cao của video.
 * @param props - video và tab
 * @returns trang
 */
async function VideoTab({ id, isAdvanced }: { id: number; isAdvanced: boolean }) {
  await connection();
  const detail = await loadVideoDetail(id);
  if (!detail) notFound();

  return isAdvanced ? <VideoAdvanced detail={detail} /> : <VideoOverview detail={detail} />;
}

async function VideoCrew({ id }: { id: number }) {
  await connection();
  const [video] = await db().select({ id: videos.id }).from(videos).where(eq(videos.id, id)).limit(1);
  if (!video) notFound();
  const jobs = await db().select({
    id: crewJobs.id, role: crewJobs.role, attempt: crewJobs.attempt,
    status: crewJobs.status, startedAt: crewJobs.startedAt,
    finishedAt: crewJobs.finishedAt, summary: crewJobs.summary,
  }).from(crewJobs).where(eq(crewJobs.videoId, id)).orderBy(asc(crewJobs.id));

  return (
    <section className="page-wrap space-y-4 px-4 py-3">
      <PageHeader title={`Đoàn phim · Video #${id}`} backHref={`/videos/${id}`} />
      <p className="text-base text-muted">Từng vai trong đoàn phim AI đã làm gì cho video này, theo thứ tự thời gian.</p>
      <Swimlane jobs={jobs} />
    </section>
  );
}
