import { PageHeader } from "@/components/ui/page-header";
import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { db } from "@/db";
import { crewJobs, videos } from "@/db/schema";
import { Swimlane } from "@/components/crew/swimlane";
import { FlowSkeleton } from "@/components/skeletons";
import { parseId } from "@/lib/params";
import type { EditorSearch } from "@/lib/studio/editor-href";
import { loadVideoDetail } from "./load-video-detail";
import { ReviewExtras } from "./review-extras";
import { VideoAdvanced } from "./video-advanced";
import { QcCard, qcEmptyText, TitleCard } from "./workbench/video-cards";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { WorkbenchLoadKind } from "./workbench/enums/WorkbenchLoadKind.enum";
import { loadWorkbench, opensRenderProgress } from "./workbench/load-workbench";
import { renderProgressProps } from "./workbench/render-progress-props";
import { RenderProgressScreen } from "./workbench/render-progress-screen";
import { NoSource } from "./workbench/no-source";
import { StaleExport } from "./workbench/stale-export";
import { reviewLabelOf, savedLabelOf, workbenchSubtitle } from "./workbench/build-detail-view";
import { narrationUrlOf } from "./workbench/stage-model";
import { Workbench } from "./workbench/workbench";
import { describeWorkbenchView } from "./workbench/workbench-view";

export default function VideoFlowPage({ params, searchParams }: PageProps<"/videos/[id]">) {
  return (
    <Suspense fallback={<FlowSkeleton />}>
      <VideoView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function VideoView({ params, searchParams }: Pick<PageProps<"/videos/[id]">, "params" | "searchParams">) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const videoId = parseId(id);
  if (search.tab === "crew") return <VideoCrew id={videoId} />;
  if (search.tab === "advanced") return <VideoAdvancedTab id={videoId} />;

  return <WorkbenchPage videoId={videoId} search={search} />;
}

/**
 * Mở tab Nâng cao của video.
 * @param props - video
 * @returns trang
 */
async function VideoAdvancedTab({ id }: { id: number }) {
  await connection();
  const detail = await loadVideoDetail(id);
  if (!detail) notFound();

  return <VideoAdvanced detail={detail} />;
}

/**
 * Mở xưởng phim của video: một màn trình phát, tài nguyên, chi tiết và timeline.
 *
 * @param props - video và query của trang
 * @returns xưởng, trang báo bản xuất cũ, hoặc chuyển hướng sang đoạn của `?shot=`
 */
async function WorkbenchPage({ videoId, search }: { videoId: number; search: EditorSearch }) {
  await connection();
  const loaded = await loadWorkbench({ videoId, search });
  if (loaded.kind === WorkbenchLoadKind.Missing) notFound();
  if (loaded.kind === WorkbenchLoadKind.Stale) return <StaleExport videoId={videoId} />;

  if (loaded.kind === WorkbenchLoadKind.Redirect) {
    redirect(loaded.href);
  }

  const { detail, tracks, editor } = loaded;
  if (opensRenderProgress(detail)) {
    const downloadHref = editor?.desk.downloadUrl ?? null;
    const progressProps = renderProgressProps({ detail, downloadHref });

    return <RenderProgressScreen {...progressProps} />;
  }

  const { view, rows, hold, poster, title } = describeWorkbenchView(detail);
  const savedLabel = savedLabelOf(editor?.history.entries ?? null);
  const subtitle = workbenchSubtitle({ channel: view.channel, chapterNo: view.chapterNo, videoId, savedLabel });
  const reviewedFacts = editor ? { reviewedAssetId: editor.model.reviewedAssetId, currentAssetId: editor.model.currentAssetId } : null;
  const reviewLabel = reviewLabelOf(reviewedFacts);
  const narrationUrl = editor ? narrationUrlOf({ videoId, assets: editor.assets }) : null;
  const aiNote = detail.phase === VideoPhase.Published || detail.canApprove ? null : hold.aiNote;
  const noSource = editor && tracks.segments.length === 0 ? <NoSource editor={editor} /> : null;
  const videoPanel = (
    <>
      <ReviewExtras detail={detail} hold={hold} />
      <QcCard rows={rows} aiNote={aiNote} emptyText={qcEmptyText(Boolean(view.assetId))} />
      <TitleCard title={title} poster={poster} />
    </>
  );

  return <Workbench view={view} tracks={tracks} editor={editor} narrationUrl={narrationUrl} subtitle={subtitle} reviewLabel={reviewLabel} videoPanel={videoPanel} noSource={noSource} />;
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
