import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { desc, eq, inArray } from "drizzle-orm";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { EdlTimeline } from "@/components/crew/edl-timeline";
import { QcSheet } from "@/components/crew/qc-sheet";
import { DoctorScoreSheet, StoryArchitectOutput } from "@/components/crew/story-architect-output";
import { db } from "@/db";
import { chapters, crewJobs, videos, type CrewJob, type VideoMeta, type VideoQc } from "@/db/schema";
import { compactDirectorShotsSchema, expandDirectorShots } from "@/../pipeline/crew/director-shots";
import { assetUrl } from "@/lib/asset-url";
import { edlSchema } from "@/lib/crew/edl";
import { DEPARTMENT_LABEL, ROSTER, roleById, type Department } from "@/lib/crew/roster";

import { scriptCritiqueSchema } from "@/lib/story/editor";

const ROOM_JOB_LIMIT = 30;
const JOB_STATUS: Record<CrewJob["status"], { label: string; tone: ChipTone }> = {
  queued: { label: "Chờ", tone: "idle" }, running: { label: "Đang làm", tone: "run" }, done: { label: "Xong", tone: "ok" },
  returned: { label: "Bị trả về", tone: "warn" }, failed: { label: "Lỗi", tone: "bad" }, skipped: { label: "Bỏ qua", tone: "idle" },
};
const ROLE_PREVIEW_LIMIT = 30;
const MEDIA_PREVIEW_LIMIT = 8;
const PERCENT_SCALE = 100;
const researchOutputSchema = z.object({
  proposal: z.object({ proposals: z.array(z.object({ title: z.string(), topic: z.string() })) }),
});

const analystOutputSchema = z.object({
  drops: z.array(z.object({ at: z.number(), drop: z.number(), shotId: z.string().nullable() })),
});

type RoomVideo = { videoId: number; meta: VideoMeta | null; assets: Record<string, number> | null };

function RoomMediaPreview({ video, department }: { video: RoomVideo; department: "production" | "growth" }) {
  const { videoId, meta, assets } = video;
  const files = Object.entries(assets ?? {}).filter(([name, id]) => {
    if (!Number.isSafeInteger(id) || id <= 0) return false;
    if (department === "growth") return /^thumb(?:nail)?(?:-[a-z])?\.(?:jpg|jpeg|png)$/.test(name);
    return /^(?:long|short)-img-\d+\.(?:jpg|jpeg|png)$/.test(name);
  }).slice(0, MEDIA_PREVIEW_LIMIT);
  if (!files.length && department === "production" && !meta?.musicSources?.length) return null;
  return (
    <article className="glass space-y-2 rounded-2xl p-4">
      <Link href={`/videos/${videoId}`} className="inline-flex min-h-11 items-center text-lg font-bold text-gold">Video #{videoId}</Link>
      {meta?.musicSources && <p className="text-sm text-muted">Nhạc: {[...new Set(meta.musicSources.map(source => source.engine))].join(" · ") || "Không có"}</p>}
      {department === "growth" && meta?.title && <p className="text-base">{meta.title}</p>}
      {department === "growth" && typeof meta?.seo?.titleScore === "number" && <p className="text-sm text-muted">Điểm tiêu đề · {meta.seo.titleScore}</p>}
      {files.length > 0 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {files.map(([file, assetId]) => (
          <Image key={file} src={assetUrl(videoId, file, assetId)} alt={file} width={320} height={180} unoptimized className="aspect-video rounded object-cover" />
        ))}
      </div>}
    </article>
  );
}

type StoredJobOutput = { output: unknown };

function FilmEditorOutput({ output }: StoredJobOutput) {
  const edl = edlSchema.safeParse(output);
  return edl.success ? <EdlTimeline edl={edl.data} /> : null;
}

function ResearchOutput({ output }: StoredJobOutput) {
  const research = researchOutputSchema.safeParse(output);
  if (!research.success) return null;
  const uniqueProposals = new Map(research.data.proposal.proposals.map((proposal) => [JSON.stringify([proposal.title, proposal.topic]), proposal]));
  return <ul className="list-disc space-y-1 pl-5 text-base">{[...uniqueProposals].map(([key, { title, topic }]) => (
    <li key={key}><strong>{title}</strong> · {topic}</li>
  ))}</ul>;
}

function DirectorOutput({ output }: StoredJobOutput) {
  const directorPreview = compactDirectorShotsSchema.safeParse(output);
  if (!directorPreview.success) return null;
  const { shots, narrationByShotId } = expandDirectorShots(directorPreview.data);
  return <details className="text-base">
    <summary>Bảng cảnh · {shots.length} cảnh</summary>
    <ol className="mt-2 max-h-64 space-y-1 overflow-auto text-sm">{shots.slice(0, ROLE_PREVIEW_LIMIT).map((shot) => (
      <li key={shot.id}>{shot.id} · {shot.start}–{shot.end}s · {shot.kind ?? "cảnh"} · {narrationByShotId[shot.id]}</li>
    ))}</ol>
  </details>;
}

function AnalystOutput({ output }: StoredJobOutput) {
  const retention = analystOutputSchema.safeParse(output);
  if (!retention.success) return null;
  const drops = new Map(retention.data.drops.map((drop) => [`${drop.at}:${drop.shotId ?? ""}`, drop]));
  return <ul className="space-y-1 text-base">{[...drops].map(([key, drop]) => (
    <li key={key}>Giây {Math.round(drop.at)} · giảm {(drop.drop * PERCENT_SCALE).toFixed(1)} điểm % {drop.shotId && `· ${drop.shotId}`}</li>
  ))}</ul>;
}

/** Critic: góp ý theo đoạn; chuyện đời (Script Doctor) thêm bảng điểm 8 trục + lý do ở trên. */
function CriticOutput({ output }: StoredJobOutput) {
  const critique = scriptCritiqueSchema.safeParse(output);
  if (!critique.success) return null;
  return (
    <div className="space-y-2">
      <DoctorScoreSheet output={output} />
      {critique.data.issues.length > 0 && <ul className="space-y-1 text-base">
        {critique.data.issues.map(({ para, kind, note }, index) => (
          <li key={index}>Đoạn {para + 1} · {kind} · {note}</li>
        ))}
      </ul>}
    </div>
  );
}

/** Outline Doctor: chấm dàn ý bằng đúng bảng điểm 7 trục của Script Doctor (không có góp ý theo đoạn). */
function OutlineDoctorOutput({ output }: StoredJobOutput) {
  return <DoctorScoreSheet output={output} />;
}

const OUTPUT_BY_ROLE = {
  "film-editor": FilmEditorOutput,
  researcher: ResearchOutput,
  director: DirectorOutput,
  analyst: AnalystOutput,
  critic: CriticOutput,
  "outline-doctor": OutlineDoctorOutput,
  "story-architect": StoryArchitectOutput,
} satisfies Partial<Record<CrewJob["role"], (props: StoredJobOutput) => React.ReactNode>>;

const SCRIPT_ROLES = new Set<CrewJob["role"]>(["writer", "script-editor", "critic"]);

function RoomJobOutput({ job, chapterId }: { job: CrewJob; chapterId: number | null }) {
  if (job.status !== "done") return null;
  const scriptLink = chapterId && SCRIPT_ROLES.has(job.role)
    ? <Link className="inline-flex min-h-11 items-center text-base text-gold underline" href={`/chapters/${chapterId}`}>Mở kịch bản hiện tại</Link>
    : null;
  if (!Object.hasOwn(OUTPUT_BY_ROLE, job.role)) return scriptLink;
  const OutputView = OUTPUT_BY_ROLE[job.role as keyof typeof OUTPUT_BY_ROLE];
  return <><OutputView output={job.output} />{scriptLink}</>;
}

export default async function RoomPage({ params }: PageProps<"/studio/room/[dept]">) {
  await connection();
  const { dept } = await params;
  const roles = ROSTER.filter((role) => role.department === dept);
  if (roles.length === 0) notFound();

  const jobs = await db().select({ job: crewJobs, qc: videos.qc, chapterId: chapters.id, meta: videos.meta, assets: videos.assets })
    .from(crewJobs)
    .leftJoin(videos, eq(crewJobs.videoId, videos.id))
    .leftJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(inArray(crewJobs.role, roles.map((role) => role.id)))
    .orderBy(desc(crewJobs.id))
    .limit(ROOM_JOB_LIMIT);
  const currentQcByVideo = new Map<number, VideoQc>();
  const currentMediaByVideo = new Map<number, RoomVideo>();
  for (const { job, qc, meta, assets } of jobs) {
    if (job.status !== "done" || !job.videoId) continue;
    if (job.role === "qc" && qc) currentQcByVideo.set(job.videoId, qc);
    if (job.role === "image-artist" || job.role === "seo" || job.role === "graphic") {
      currentMediaByVideo.set(job.videoId, { videoId: job.videoId, meta, assets });
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <PageHeader title={DEPARTMENT_LABEL[dept as Department]} backHref="/studio/crew" />
      <p className="text-base text-muted">Các lượt làm việc gần nhất của phòng, mới nhất trước.</p>
      {jobs.length === 0 && <p className="glass rounded-2xl p-4 text-base text-muted">Phòng chưa có lượt làm việc nào. Khi video chạy qua phòng này, kết quả sẽ hiện ở đây.</p>}
      {jobs.map(({ job, chapterId }) => {
        return (
          <article key={job.id} className="glass min-w-0 space-y-2 rounded-2xl p-4">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href={`/studio/crew/${job.role}`} className="inline-flex min-h-11 items-center text-lg font-bold">{roleById(job.role).title}</Link>
              <Chip tone={JOB_STATUS[job.status].tone}>{JOB_STATUS[job.status].label}</Chip>
              {job.videoId && <Link href={`/videos/${job.videoId}?tab=crew`} className="inline-flex min-h-11 items-center text-base text-gold">Video #{job.videoId}</Link>}
            </header>
            {job.summary && <p className="break-words text-base">{job.summary}</p>}
            <RoomJobOutput job={job} chapterId={job.chapterId ?? chapterId} />
          </article>
        );
      })}
      {(dept === "production" || dept === "growth") && currentMediaByVideo.size > 0 && <Section title="Tư liệu của bản video hiện tại">
        {[...currentMediaByVideo.values()].map((video) => <RoomMediaPreview key={video.videoId} video={video} department={dept} />)}
      </Section>}
      {currentQcByVideo.size > 0 && <Section title="QC của bản video hiện tại">
        {[...currentQcByVideo].map(([videoId, qc]) => (
          <article className="space-y-2" key={videoId}>
            <Link href={`/videos/${videoId}`} className="inline-flex min-h-11 items-center text-lg font-bold text-gold">Video #{videoId}</Link>
            <QcSheet qc={qc} videoUrl={`/api/videos/${videoId}/long.mp4`} />
          </article>
        ))}
      </Section>}
    </div>
  );
}
