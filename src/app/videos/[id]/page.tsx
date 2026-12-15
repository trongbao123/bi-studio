import { PageHeader } from "@/components/ui/page-header";
import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { Swimlane } from "@/components/crew/swimlane";
import { FlowSkeleton } from "@/components/skeletons";
import { FlowStudio } from "@/components/flow/flow-studio";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { loadFlowPage } from "@/lib/flow/data";
import { reviewScores } from "@/lib/home-queries";
import { scriptScoreVerdict } from "@/lib/chapter-doctor";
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
    // Desktop: phủ toàn màn hình (che cả menu site) — màn flow có thanh trên riêng, giống app n8n. Điện thoại: trang cuộn thường, nằm trong khung ứng dụng.
    <div className="flow-dark text-foreground lg:fixed lg:inset-0 lg:z-30 lg:bg-[#07080d] lg:[background-image:radial-gradient(ellipse_70%_50%_at_15%_0%,rgba(124,92,255,.16),transparent_70%),radial-gradient(ellipse_60%_45%_at_90%_100%,rgba(34,211,238,.1),transparent_70%)]">
      <VideoFlow id={parseId(id)} />
    </div>
  );
}

async function VideoFlow({ id }: { id: number }) {
  await connection();
  const page = await loadFlowPage(id);
  if (!page) notFound();
  const [scores, thresholds] = await Promise.all([reviewScores([id]), loadQcThresholds()]);
  const doctor = scores.get(id)?.doctor ?? null;
  const videoScores = { qc: scores.get(id)?.qc ?? null, doctor, qcPass: thresholds.pass, doctorVerdict: doctor === null ? null : scriptScoreVerdict(doctor, page.data.series.narratorKind) };

  return <FlowStudio radioEditor={page.radioEditor} data={page.data} layout={page.layout} layoutH={page.layoutH} subLayout={page.subLayout} subLayoutH={page.subLayoutH} scores={videoScores} longAssetId={page.longAssetId} />;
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
