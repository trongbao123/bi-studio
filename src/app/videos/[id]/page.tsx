import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { Swimlane } from "@/components/crew/swimlane";
import { FlowSkeleton } from "@/components/skeletons";
import { FlowStudio } from "@/components/flow/flow-studio";
import { loadFlowPage } from "@/lib/flow/data";
import { parseId } from "@/lib/params";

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


  return (
    // Phủ toàn màn hình (che cả menu site) — màn flow có thanh trên riêng, giống app n8n.
    <div className="flow-dark fixed inset-0 z-30 bg-[#07080d] [background-image:radial-gradient(ellipse_70%_50%_at_15%_0%,rgba(124,92,255,.16),transparent_70%),radial-gradient(ellipse_60%_45%_at_90%_100%,rgba(34,211,238,.1),transparent_70%)] text-foreground">
      <VideoFlow id={parseId(id)} />
    </div>
  );
}

async function VideoFlow({ id }: { id: number }) {
  await connection();
  const page = await loadFlowPage(id);
  if (!page) notFound();
  return <FlowStudio data={page.data} layout={page.layout} layoutH={page.layoutH} subLayout={page.subLayout} subLayoutH={page.subLayoutH} />;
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
    <section className="space-y-4">
      <nav className="flex flex-wrap gap-3 text-sm">
        <Link href={`/videos/${id}`} className="btn-secondary">Tiến trình</Link>
        <Link href="/studio" className="btn-secondary">Command Center</Link>
      </nav>
      <h1 className="text-xl font-semibold">Đoàn phim · Video #{id}</h1>
      <Swimlane jobs={jobs} />
    </section>
  );
}
