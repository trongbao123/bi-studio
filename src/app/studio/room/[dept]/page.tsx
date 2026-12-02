import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { EdlTimeline } from "@/components/crew/edl-timeline";
import { QcSheet } from "@/components/crew/qc-sheet";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { edlSchema } from "@/lib/crew/edl";
import { DEPARTMENT_LABEL, ROSTER, roleById, type Department } from "@/lib/crew/roster";

const ROOM_JOB_LIMIT = 30;

export default async function RoomPage({ params }: PageProps<"/studio/room/[dept]">) {
  await connection();
  const { dept } = await params;
  const roles = ROSTER.filter((role) => role.department === dept);
  if (roles.length === 0) notFound();

  const jobs = await db().select({ job: crewJobs, qc: videos.qc })
    .from(crewJobs)
    .leftJoin(videos, eq(crewJobs.videoId, videos.id))
    .where(inArray(crewJobs.role, roles.map((role) => role.id)))
    .orderBy(desc(crewJobs.id))
    .limit(ROOM_JOB_LIMIT);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Đoàn phim" title={DEPARTMENT_LABEL[dept as Department]} />
      {jobs.length === 0 && <p className="text-sm text-muted">Phòng chưa có lượt làm việc.</p>}
      {jobs.map(({ job, qc }) => {
        const edl = job.role === "film-editor" ? edlSchema.safeParse(job.output) : null;
        return (
          <article key={job.id} className="glass min-w-0 space-y-2 rounded-xl p-4">
            <header className="flex flex-wrap gap-2">
              <Link href={`/studio/crew/${job.role}`} className="font-semibold">{roleById(job.role).title}</Link>
              {job.videoId && <Link href={`/videos/${job.videoId}?tab=crew`} className="text-sm text-gold">Video #{job.videoId}</Link>}
              <span className="text-xs text-muted">{job.status}</span>
            </header>
            {job.summary && <p className="break-words text-sm">{job.summary}</p>}
            {edl?.success && <EdlTimeline edl={edl.data} />}
            {job.role === "qc" && qc && <QcSheet qc={qc} videoUrl={job.videoId ? `/api/videos/${job.videoId}/long.mp4` : undefined} />}
          </article>
        );
      })}
    </div>
  );
}
