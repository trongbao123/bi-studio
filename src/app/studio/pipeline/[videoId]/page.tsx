import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import Link from "next/link";
import { connection } from "next/server";
import { isLifeStory } from "@/lib/story/life";
import { videoEditorHref } from "@/lib/studio/editor-href";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { shotIdOf } from "@/lib/crew/edl";
import { failedImageSceneLink, historyMatrixRows, qcIssuesByShot, sceneMatrixScope, sceneNarration, type SceneMatrixScope } from "@/lib/crew/scene-matrix";
import { PlaySceneButton, ScenePlayer, SceneRow } from "./scene-player";
import { loadManualEditorVideo, type ManualSource } from "@/lib/crew/edl-draft";
import { normalizeProgress } from "@/lib/flow/progress";

const LABELS = ["Kịch bản", "Ảnh", "Clip", "Giọng", "Dựng", "QC"];
const DONE = <span className="text-emerald-300" title="Đã ghi nhận">✓ Có</span>;
const UNKNOWN = <span className="text-muted" title="Chưa có dữ liệu">— Chưa có</span>;
/** Loại hình của cảnh trong bản dựng (cột Ảnh). */
const SHOT_KIND_LABEL: Record<string, string> = { art: "Ảnh vẽ", map: "Bản đồ", terrain: "Địa hình 3D", card: "Thẻ chữ" };

function clipStatus(ok: boolean | undefined) {
  if (ok === undefined) return UNKNOWN;
  if (ok) return DONE;
  return <span title="Clip lỗi" className="text-rose-300">✕ Lỗi</span>;
}

/** Mỗi hàng thuộc một lần sản xuất hoặc một bản xuất xác định. */
export default function SceneProductionPage({ params }: PageProps<"/studio/pipeline/[videoId]">) {
  return <Suspense fallback={<p role="status">Đang tải phân cảnh…</p>}><SceneMatrix params={params} /></Suspense>;
}

async function SceneMatrix({ params }: Pick<PageProps<"/studio/pipeline/[videoId]">, "params">) {
  await connection();
  const id = Number((await params).videoId);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const [video, [record]] = await Promise.all([
    loadManualEditorVideo(id),
    db().select({ progress: videos.progress, runUrl: videos.runUrl }).from(videos).where(eq(videos.id, id)),
  ]);
  if (!video || !record) notFound();
  const scope = sceneMatrixScope({ videoId: id, runUrl: record.runUrl, progress: record.progress });
  const jobs = await sceneMatrixAttempts(scope);
  const rows = runtimeRows({ channel: video.channel, rawProgress: record.progress, scope, jobs });
  const source = video.source;
  const issuesByShot = qcIssuesByShot(source?.assetId, video.qc);
  const life = isLifeStory(video);
  const exportedRowOf = (shot: ManualSource["shots"][number], exported: ManualSource) => {
    const issue = issuesByShot.get(shot.id);
    const editor = videoEditorHref({ videoId: id, life, query: { asset: exported.assetId, shot: shot.id } });
    const narration = sceneNarration(exported.cues, shot.start, shot.end);
    const segment = { from: exported.bodyOffset + shot.start, to: exported.bodyOffset + shot.end, narration };
    return { id: shot.id, segment, cells: [
      narration ? <p className="line-clamp-3 text-left text-base" title={narration}>{narration}</p> : UNKNOWN,
      <span key="kind" className="text-base text-muted">{SHOT_KIND_LABEL[shot.kind ?? "art"]}</span>,
      <PlaySceneButton key="play" shotId={shot.id} from={segment.from} to={segment.to} />,
      narration ? DONE : UNKNOWN,
      <Link key="edit" className="inline-flex min-h-11 items-center text-cyan-300 hover:underline" href={editor} aria-label={`Mở timeline cảnh ${shot.id}`}>Mở timeline</Link>,
      issue ? <details><summary className="min-h-11 cursor-pointer py-2 text-amber-300">Cần xem</summary><p className="text-sm">{issue.note}</p></details> : UNKNOWN] };
  };
  const exportedRows = source?.shots.map(shot => exportedRowOf(shot, source)) ?? [];
  const tables = [{ title: "Tiến trình sản xuất", records: rows }, { title: `Bản dựng #${source?.assetId}`, records: exportedRows }].map(({ title, records }) => {
      if (!records.length) return null;
      return <Section key={title} title={`${title} · ${records.length} cảnh`}>
        <ul className="space-y-3">{records.map(row => <MatrixRow key={row.id} row={row} />)}</ul>
      </Section>;
    });
  return <section className="page-wrap space-y-4">
    <PageHeader title="Phân cảnh" backHref={`/videos/${id}`} />
    <p className="text-base text-muted">{video.title}</p>
    {source ? <ScenePlayer src={`/api/videos/${id}/long.mp4?v=${source.assetId}`}><div className="space-y-4">{tables}</div></ScenePlayer> : tables}
    {!rows.length && !exportedRows.length && <p className="glass rounded-2xl p-4 text-base text-muted">Chưa ghi nhận dữ liệu theo từng cảnh cho bản dựng này. Dữ liệu sẽ có sau khi video được dựng.</p>}
    <p className="text-sm text-muted">✓ Có = đã ghi nhận · — Chưa có = chưa có dữ liệu theo cảnh</p>
  </section>;
}


type MatrixRecord = { id: string; cells: React.ReactNode[]; segment?: { from: number; to: number; narration: string } };

/** Một cảnh là một thẻ: mã cảnh + lưới nhãn/giá trị; cảnh của bản dựng (có `segment`) mở được video đúng đoạn ngay trong thẻ. */
function MatrixRow({ row }: { row: MatrixRecord }) {
  const body = <>
    <p className="text-lg font-bold">{row.id}</p>
    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 text-base sm:grid-cols-3">
      {row.cells.map((cell, index) => (
        <div key={LABELS[index]} className={`min-w-0 ${index === 0 && row.segment ? "col-span-full" : ""}`}>
          <dt className="text-sm text-muted">{LABELS[index]}</dt><dd>{cell}</dd>
        </div>
      ))}
    </dl>
  </>;
  if (!row.segment) return <li className="rounded-xl bg-white/[.04] p-3">{body}</li>;
  return <SceneRow shotId={row.id} {...row.segment}>{body}</SceneRow>;
}

async function sceneMatrixAttempts(scope: SceneMatrixScope) {
  const { videoId, runUrl, directorJobId, imageJobId } = scope;
  const ids = [directorJobId, imageJobId].filter((jobId): jobId is number => jobId !== undefined);
  if (!runUrl || !ids.length) return [];
  return db().select({
    id: crewJobs.id, role: crewJobs.role, status: crewJobs.status, videoId: crewJobs.videoId,
    runUrl: crewJobs.runUrl, output: crewJobs.output,
  }).from(crewJobs).where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.runUrl, runUrl), inArray(crewJobs.id, ids)));
}

type SceneRuntime = {
  channel: string;
  rawProgress: unknown;
  scope: SceneMatrixScope;
  jobs: Awaited<ReturnType<typeof sceneMatrixAttempts>>;
};

function runtimeRows({ channel, rawProgress, scope, jobs }: SceneRuntime) {
  if (channel === "lich-su") {
    const job = jobs.find(({ id }) => id === scope.directorJobId);
    return historyMatrixRows({ scope, job }).map(({ shotId, script }) => ({
      id: shotId,
      cells: [script ? DONE : UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN],
    }));
  }

  const progress = normalizeProgress(rawProgress);
  const clips = new Map(progress.i2v?.clips.filter(clip => Number.isInteger(clip?.scene)).map(clip => [clip.scene, clip]));
  const scenes = progress.scenes?.long.filter(scene => Number.isInteger(scene?.i) && scene.i >= 0) ?? [];
  const job = jobs.find(({ id }) => id === scope.imageJobId);
  return scenes.map((scene) => {
    const shotId = shotIdOf(scene.i);
    const failedLink = failedImageSceneLink({ scope, job, shotId });
    const hasNarration = typeof scene.text === "string" && Boolean(scene.text.trim());
    return { id: shotId, cells: [hasNarration ? DONE : UNKNOWN,
      sceneImageCell({ failedLink, shotId, recorded: scene.file === `long-img-${scene.i}.jpg` }),
      clipStatus(clips.get(scene.i)?.ok), UNKNOWN, UNKNOWN, UNKNOWN] };
  });
}

function sceneImageCell({ failedLink, shotId, recorded }: { failedLink: string | null; shotId: string; recorded: boolean }) {
  if (failedLink) return (
    <Link href={failedLink} aria-label={`Mở lỗi Image Artist cảnh ${shotId}`} className="text-red-400 hover:underline">Lỗi ↗</Link>
  );
  return recorded ? DONE : UNKNOWN;
}
