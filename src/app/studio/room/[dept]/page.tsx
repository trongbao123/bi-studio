import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { desc, eq, inArray } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { EdlTimeline } from "@/components/crew/edl-timeline";
import { QcSheet } from "@/components/crew/qc-sheet";
import { db } from "@/db";
import { chapters, crewJobs, videos, type CrewJob, type VideoQc } from "@/db/schema";
import { compactDirectorShotsSchema, expandDirectorShots } from "@/../pipeline/crew/director-shots";
import { edlSchema } from "@/lib/crew/edl";
import { DEPARTMENT_LABEL, ROSTER, roleById, type Department } from "@/lib/crew/roster";

const ROOM_JOB_LIMIT = 30;
const ROLE_PREVIEW_LIMIT = 30;
const researchOutputSchema = z.object({
  proposal: z.object({ proposals: z.array(z.object({ title: z.string(), topic: z.string() })) }),
});

function RoomJobOutput({ job, chapterId }: { job: CrewJob; chapterId: number | null }) {
  if (job.status !== "done") return null;
  if (job.role === "film-editor") {
    const edl = edlSchema.safeParse(job.output);
    return edl.success ? <EdlTimeline edl={edl.data} /> : null;
  }
  if (job.role === "researcher") {
    const output = researchOutputSchema.safeParse(job.output);
    if (!output.success) return null;
    const uniqueProposals = new Map(output.data.proposal.proposals.map((proposal) => [JSON.stringify([proposal.title, proposal.topic]), proposal]));
    return <ul className="list-disc space-y-1 pl-5 text-sm">{[...uniqueProposals].map(([key, { title, topic }]) => (
      <li key={key}><strong>{title}</strong> · {topic}</li>
    ))}</ul>;
  }
  if (job.role === "director") {
    const directorPreview = compactDirectorShotsSchema.safeParse(job.output);
    if (!directorPreview.success) return null;
    const { shots, narrationByShotId } = expandDirectorShots(directorPreview.data);
    return <details className="text-sm">
      <summary>Bảng cảnh · {shots.length} cảnh</summary>
      <ol className="mt-2 max-h-64 space-y-1 overflow-auto">{shots.slice(0, ROLE_PREVIEW_LIMIT).map((shot) => (
        <li key={shot.id}>{shot.id} · {shot.start}–{shot.end}s · {shot.kind ?? "cảnh"} · {narrationByShotId[shot.id]}</li>
      ))}</ol>
    </details>;
  }
  if (chapterId && (job.role === "writer" || job.role === "script-editor" || job.role === "critic")) {
    return <Link className="text-sm text-gold underline" href={`/chapters/${chapterId}`}>Mở kịch bản hiện tại</Link>;
  }
  return null;
}

export default async function RoomPage({ params }: PageProps<"/studio/room/[dept]">) {
  await connection();
  const { dept } = await params;
  const roles = ROSTER.filter((role) => role.department === dept);
  if (roles.length === 0) notFound();

  const jobs = await db().select({ job: crewJobs, qc: videos.qc, chapterId: chapters.id })
    .from(crewJobs)
    .leftJoin(videos, eq(crewJobs.videoId, videos.id))
    .leftJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(inArray(crewJobs.role, roles.map((role) => role.id)))
    .orderBy(desc(crewJobs.id))
    .limit(ROOM_JOB_LIMIT);
  const currentQcByVideo = new Map<number, VideoQc>();
  for (const { job, qc } of jobs) {
    if (job.role === "qc" && job.status === "done" && job.videoId && qc) currentQcByVideo.set(job.videoId, qc);
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Đoàn phim" title={DEPARTMENT_LABEL[dept as Department]} />
      {jobs.length === 0 && <p className="text-sm text-muted">Phòng chưa có lượt làm việc.</p>}
      {jobs.map(({ job, chapterId }) => {
        return (
          <article key={job.id} className="glass min-w-0 space-y-2 rounded-xl p-4">
            <header className="flex flex-wrap gap-2">
              <Link href={`/studio/crew/${job.role}`} className="font-semibold">{roleById(job.role).title}</Link>
              {job.videoId && <Link href={`/videos/${job.videoId}?tab=crew`} className="text-sm text-gold">Video #{job.videoId}</Link>}
              <span className="text-xs text-muted">{job.status}</span>
            </header>
            {job.summary && <p className="break-words text-sm">{job.summary}</p>}
            <RoomJobOutput job={job} chapterId={job.chapterId ?? chapterId} />
          </article>
        );
      })}
      {currentQcByVideo.size > 0 && <section aria-labelledby="current-qc" className="space-y-3">
        <h2 id="current-qc" className="font-semibold">QC của bản video hiện tại</h2>
        {[...currentQcByVideo].map(([videoId, qc]) => (
          <article className="glass space-y-2 rounded-xl p-4" key={videoId}>
            <Link href={`/videos/${videoId}`} className="font-medium text-gold">Video #{videoId}</Link>
            <QcSheet qc={qc} videoUrl={`/api/videos/${videoId}/long.mp4`} />
          </article>
        ))}
      </section>}
    </div>
  );
}
