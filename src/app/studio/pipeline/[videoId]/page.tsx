import { WorkspaceBackLink } from "@/components/workspace-back-link";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { shotIdOf } from "@/lib/crew/edl";
import { failedImageSceneLink, historyMatrixRows, qcIssuesByShot, sceneMatrixScope, sceneNarration, type SceneMatrixScope } from "@/lib/crew/scene-matrix";
import { PlaySceneButton, ScenePlayer, SceneRow } from "./scene-player";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";
import { normalizeProgress } from "@/lib/flow/progress";

const COLUMNS = ["Cảnh", "Script", "Ảnh", "Video", "Voice", "Edit", "QC"];
const DONE = <span className="text-emerald-400" title="Đã ghi nhận" aria-label="Đã ghi nhận">✓</span>;
const UNKNOWN = <span className="text-zinc-500" title="Chưa có dữ liệu" aria-label="Chưa có dữ liệu">—</span>;
/** Loại hình của cảnh trong bản dựng (cột Ảnh). */
const SHOT_KIND_LABEL: Record<string, string> = { art: "Ảnh vẽ", map: "Bản đồ", terrain: "Địa hình 3D", card: "Thẻ chữ" };

function clipStatus(ok: boolean | undefined) {
  if (ok === undefined) return UNKNOWN;
  if (ok) return DONE;
  return <span title="Clip lỗi" className="text-red-400">Lỗi</span>;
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
  const exportedRows = source?.shots.map(shot => {
    const issue = issuesByShot.get(shot.id);
    const editor = `/studio/edit/${id}?asset=${source.assetId}&shot=${encodeURIComponent(shot.id)}`;
    const narration = sceneNarration(source.cues, shot.start, shot.end);
    const segment = { from: source.bodyOffset + shot.start, to: source.bodyOffset + shot.end, narration };
    return { id: shot.id, segment, cells: [
      narration ? <p className="line-clamp-2 max-w-md text-left text-xs" title={narration}>{narration}</p> : UNKNOWN,
      <span key="kind" className="text-xs text-muted">{SHOT_KIND_LABEL[shot.kind ?? "art"]}</span>,
      <PlaySceneButton key="play" shotId={shot.id} from={segment.from} to={segment.to} />,
      narration ? DONE : UNKNOWN,
      <Link key="edit" className="text-cyan-300 hover:underline" href={editor} aria-label={`Mở timeline cảnh ${shot.id}`}>Timeline ↗</Link>,
      issue ? <details><summary className="cursor-pointer text-amber-300">Cần xem</summary>{issue.note}</details> : UNKNOWN] };
  }) ?? [];
  const tables = [{ title: "Tiến trình sản xuất", records: rows }, { title: `Bản dựng #${source?.assetId}`, records: exportedRows }].map(({ title, records }) => {
      if (!records.length) return null;
      return <section key={title} className="overflow-x-auto rounded-lg border border-border bg-surface-1"><h2 className="p-3 text-sm font-semibold">{title} · {records.length} cảnh</h2>
        <table className="w-full text-center text-sm"><thead className="bg-white/5 text-muted"><tr>{COLUMNS.map(col => <th key={col} className="px-3 py-2">{col}</th>)}</tr></thead>
          <tbody>{records.map(row => <MatrixRow key={row.id} row={row} />)}</tbody>
        </table></section>;
    });
  return <section className="space-y-4">
    <WorkspaceBackLink fallbackHref="/videos" className="text-sm text-muted">← Quay lại</WorkspaceBackLink>
    <header><h1 className="text-xl font-semibold">Ma trận phân cảnh</h1><p className="text-sm text-muted">{video.title}</p></header>
    {source ? <ScenePlayer src={`/api/videos/${id}/long.mp4?v=${source.assetId}`}><div className="space-y-4">{tables}</div></ScenePlayer> : tables}
    {!rows.length && !exportedRows.length && <p>Chưa ghi nhận dữ liệu theo từng cảnh cho bản dựng này.</p>}
    <p className="text-xs text-muted">✓ Đã ghi nhận · — Chưa có dữ liệu theo cảnh</p>
  </section>;
}


type MatrixRecord = { id: string; cells: React.ReactNode[]; segment?: { from: number; to: number; narration: string } };

/** Dòng ma trận; dòng bản dựng (có `segment`) mở được video đúng cảnh ngay bên dưới. */
function MatrixRow({ row }: { row: MatrixRecord }) {
  const cells = <><th className="p-2">{row.id}</th>{row.cells.map((cell, index) => <td key={COLUMNS[index + 1]} className="px-2 py-1.5">{cell}</td>)}</>;
  if (!row.segment) return <tr className="border-t border-border">{cells}</tr>;
  return <SceneRow shotId={row.id} {...row.segment} colSpan={COLUMNS.length}>{cells}</SceneRow>;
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
