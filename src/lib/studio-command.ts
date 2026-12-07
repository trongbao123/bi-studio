import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { staleRunningCutoff } from "@/lib/crew/stale-jobs";
import { db } from "@/db";
import { chapters, crewJobs, series, videos, type Video } from "@/db/schema";
import { visibleChannelFilter } from "@/lib/channel-filter";
import { parseQcScoreFromError } from "@/lib/crew/queries";
import type { NodeId } from "@/lib/flow/model";
import { normalizeProgress, type Part } from "@/lib/flow/progress";

const PRODUCTION_PREVIEW_LIMIT = 12;
const BOTTLENECK_WINDOW_MS = 7 * 86_400_000;
const SECONDS_PER_MINUTE = 60;
export const STUDIO_PAGE_SIZE = 24;
const MAX_STUDIO_PAGE = 10_000;

const STAGE_LABELS: Record<NodeId, string> = {
  trigger: "Khởi động",
  agent: "Kịch bản & kế hoạch",
  tts: "Giọng đọc",
  images: "Ảnh cảnh",
  i2v: "Tạo clip chuyển động",
  video: "Hậu kỳ & QC",
  youtube: "Đăng video",
};
const PIPELINE_STEPS: NodeId[] = ["youtube", "video", "i2v", "images", "tts", "agent", "trigger"];
const VIDEO_LABELS: Record<Video["status"], string> = {
  queued: "Chờ sản xuất",
  rendering: "Đang sản xuất",
  ready: "Sẵn sàng đăng",
  failed: "Lỗi sản xuất",
  published: "Đã đăng",
  awaiting_approval: "Chờ duyệt",
  held: "Giữ lại để xử lý",
};

type ProductionStageInput = Pick<Video, "status" | "uploadStatus"> & { steps: unknown; historyFinishPending?: boolean; waiting?: boolean };

/** Describe the latest recorded running step without synthesizing whole-film completion. */
export function productionStage({ status, uploadStatus, steps, historyFinishPending, waiting }: ProductionStageInput): { label: string; progress: Part | null } {
  if (uploadStatus === "failed" && status !== "rendering") return { label: "Lỗi đăng video", progress: null };
  if (uploadStatus === "uploading") return { label: "Đang đăng video", progress: null };
  if (waiting && status !== "rendering") return { label: VIDEO_LABELS.awaiting_approval, progress: null };
  if (status !== "rendering") return { label: VIDEO_LABELS[status], progress: null };
  if (historyFinishPending) return { label: "Hoàn tất ảnh bìa & ghi công", progress: null };
  const recordedSteps = normalizeProgress({ steps }).steps;
  const running = PIPELINE_STEPS.find((step) => recordedSteps[step]?.state === "run");
  if (!running) return { label: VIDEO_LABELS.rendering, progress: null };
  const measured = recordedSteps[running]?.long;
  const progress = measured && Number.isFinite(measured.total) && measured.total > 0 &&
    Number.isFinite(measured.done) && measured.done >= 0 && measured.done <= measured.total ? measured : null;
  return { label: STAGE_LABELS[running], progress };
}

const ASSET_LABELS = {
  "long.mp4": "Video dài",
  "short.mp4": "Video ngắn",
  "thumbnail.jpg": "Ảnh bìa",
  "narration.m4a": "Giọng đọc",
  "youtube.txt": "Nội dung đăng",
} as const;

const AUDIO_ASSETS: ReadonlySet<string> = new Set(["narration.m4a"]);

/** Link existing release aliases with the observed asset ID as the request version. */
export function assetLinks(videoId: number, assets: Video["assets"], kind?: "video" | "audio") {
  return Object.entries(ASSET_LABELS).flatMap(([name, label]) => {
    if (kind && AUDIO_ASSETS.has(name) !== (kind === "audio")) return [];
    const assetId = assets[name];
    if (!Number.isSafeInteger(assetId) || assetId < 1) return [];
    return [{ file: name as keyof typeof ASSET_LABELS, label, href: `/api/videos/${videoId}/${name}?v=${assetId}` }];
  });
}

function waitingForApproval() {
  return or(eq(videos.status, "awaiting_approval"), and(eq(videos.status, "failed"), like(videos.error, "QC: approval%")))!;
}

function activeProduction() {
  return or(eq(videos.status, "rendering"), eq(videos.uploadStatus, "uploading"))!;
}

function needsIntervention() {
  const failedWork = or(eq(videos.uploadStatus, "failed"), eq(videos.status, "held"),
    and(eq(videos.status, "failed"), sql`${waitingForApproval()} is not true`));
  return and(sql`${activeProduction()} is not true`, failedWork)!;
}

function needsAttention() {
  return sql<boolean>`coalesce(${or(waitingForApproval(), needsIntervention())}, false) and ${activeProduction()} is not true`;
}

function inProduction() {
  return and(or(inArray(videos.status, ["queued", "rendering", "ready"]), eq(videos.uploadStatus, "uploading")),
    sql`(${needsAttention()}) = false`)!;
}

const filmFields = {
  id: videos.id, title: chapters.title, projectTitle: series.title, projectId: series.id, channel: series.channel,
  status: videos.status, uploadStatus: videos.uploadStatus, updatedAt: videos.updatedAt,
  error: videos.error, uploadError: videos.uploadError,
};

async function productionSummary(channel: string | null) {
  const [totals] = await db().select({
    films: sql<number>`count(*) filter (where ${inProduction()})`.mapWith(Number),
    projects: sql<number>`count(distinct ${series.id}) filter (where ${inProduction()})`.mapWith(Number),
    rendering: sql<number>`count(*) filter (where ${inProduction()} and ${videos.status} = 'rendering')`.mapWith(Number),
    approving: sql<number>`count(*) filter (where ${waitingForApproval()} and ${activeProduction()} is not true)`.mapWith(Number),
    attention: sql<number>`count(*) filter (where ${needsIntervention()})`.mapWith(Number),
  }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id))
    .innerJoin(series, eq(chapters.seriesId, series.id)).where(visibleChannelFilter(channel));
  return totals;
}

type PreviewBucket = "production" | "attention";

async function productionFilms(channel: string | null, bucket: PreviewBucket) {
  const isAttention = bucket === "attention";
  const belongsInPreview = isAttention
    ? sql`(${needsAttention()}) = true`
    : inProduction();
  const priority = isAttention
    ? sql`case when ${needsIntervention()} then 0 else 1 end`
    : sql`case when ${activeProduction()} then 0
        when ${videos.status} = 'queued' then 1 else 2 end`;
  return db().select({
    ...filmFields,
    waiting: sql<boolean>`coalesce(${waitingForApproval()}, false)`,
    steps: sql<unknown>`${videos.progress}->'steps'`,
    historyFinishPending: sql<boolean>`coalesce(${videos.meta}->>'historyFinishPending' = 'true', false)`,
  }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id))
    .innerJoin(series, eq(chapters.seriesId, series.id)).where(and(visibleChannelFilter(channel), belongsInPreview))
    .orderBy(priority, desc(videos.updatedAt), desc(videos.id))
    .limit(PRODUCTION_PREVIEW_LIMIT + 1);
}

/** Return full-scope counts, independent previews, and live crew attempts for the displayed films. */
export async function studioProduction(channel: string | null) {
  const [totals, productionRows, attentionRows] = await Promise.all([
    productionSummary(channel),
    productionFilms(channel, "production"),
    productionFilms(channel, "attention"),
  ]);
  const productionFilmsShown = productionRows.slice(0, PRODUCTION_PREVIEW_LIMIT);
  const attentionFilmsShown = attentionRows.slice(0, PRODUCTION_PREVIEW_LIMIT);
  const films = [...productionFilmsShown, ...attentionFilmsShown];
  const running = films.length ? await db().select({
    id: crewJobs.id, filmId: crewJobs.videoId, role: crewJobs.role, model: crewJobs.model, summary: crewJobs.summary,
  }).from(crewJobs).where(and(eq(crewJobs.status, "running"), gte(crewJobs.startedAt, staleRunningCutoff()), inArray(crewJobs.videoId, films.map(({ id }) => id))))
    .orderBy(desc(crewJobs.id)) : [];
  const jobsByFilm = new Map<number, typeof running>();
  for (const job of running) {
    if (job.filmId === null) continue;
    const jobs = jobsByFilm.get(job.filmId) ?? [];
    jobs.push(job);
    jobsByFilm.set(job.filmId, jobs);
  }
  const buildFilmPreview = (film: (typeof films)[number]) => ({
    ...film, stage: productionStage(film), jobs: jobsByFilm.get(film.id) ?? [],
  });
  return {
    totals,
    production: { films: productionFilmsShown.map(buildFilmPreview), truncated: productionRows.length > PRODUCTION_PREVIEW_LIMIT },
    attention: { films: attentionFilmsShown.map(buildFilmPreview), truncated: attentionRows.length > PRODUCTION_PREVIEW_LIMIT },
  };
}

/** Rank completed work by measured duration within the selected projects. */
export async function studioBottleneck(channel: string | null) {
  const cutoff = new Date(Date.now() - BOTTLENECK_WINDOW_MS);
  const elapsed = sql`extract(epoch from (${crewJobs.finishedAt} - ${crewJobs.startedAt}))`;
  const totalElapsed = sql`sum(${elapsed})`;
  const [leader] = await db().select({
    role: crewJobs.role,
    measuredJobs: sql<number>`count(*)`.mapWith(Number),
    meanMinutes: sql<number>`avg(${elapsed}) / ${SECONDS_PER_MINUTE}`.mapWith(Number),
  }).from(crewJobs).leftJoin(videos, eq(crewJobs.videoId, videos.id))
    .leftJoin(chapters, eq(chapters.id, sql`coalesce(${videos.chapterId}, ${crewJobs.chapterId})`))
    .innerJoin(series, eq(series.id, sql`coalesce(${chapters.seriesId}, ${crewJobs.seriesId})`))
    .where(and(visibleChannelFilter(channel), inArray(crewJobs.status, ["done", "returned", "failed", "skipped"]),
      gte(crewJobs.startedAt, cutoff), isNotNull(crewJobs.finishedAt), gt(crewJobs.finishedAt, crewJobs.startedAt)))
    .groupBy(crewJobs.role).orderBy(desc(totalElapsed), asc(crewJobs.role)).limit(1);
  return leader ?? null;
}

/** Clamp pagination input before using it as an offset. */
export function studioPage(value: string | string[] | undefined): number {
  const page = typeof value === "string" ? Number(value) : 1;
  return Number.isSafeInteger(page) && page > 0 && page <= MAX_STUDIO_PAGE ? page : 1;
}

/** List only unpublished reviewable rows with their exact reviewed asset identities. */
export async function studioApprovalQueue(channel: string | null, page: number) {
  const approvalScore = sql`case when jsonb_typeof(${videos.qc}->'score') = 'number' then (${videos.qc}->>'score')::double precision end`;
  const rows = await db().select({
    ...filmFields, qc: videos.qc, assets: videos.assets, waiting: sql<boolean>`coalesce(${waitingForApproval()}, false)`,
  }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id)).innerJoin(series, eq(chapters.seriesId, series.id))
    .where(and(visibleChannelFilter(channel), or(waitingForApproval(), eq(videos.status, "held")),
      isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, ["none", "failed"])))
    .orderBy(desc(sql`coalesce(${waitingForApproval()}, false)`), sql`${approvalScore} asc nulls first`, asc(videos.updatedAt), asc(videos.id))
    .limit(STUDIO_PAGE_SIZE + 1).offset((page - 1) * STUDIO_PAGE_SIZE);
  return rows.map(({ qc, error, assets, ...film }) => ({
    ...film, assetId: assets["long.mp4"] ?? null, error: error ?? "", score: qc ? qc.score : parseQcScoreFromError(error ?? ""),
  }));
}

/** Select recent canonical video and audio artifacts with database-side existence filtering. */
export async function studioMediaAssets(channel: string | null, page: number, kind: "video" | "audio") {
  const names = Object.keys(ASSET_LABELS).filter((name) => AUDIO_ASSETS.has(name) === (kind === "audio"));
  const available = sql.join(names.map((name) => sql`coalesce(${videos.assets}->>${name}, '') ~ '^[1-9][0-9]*$'`), sql` or `);
  const rows = await db().select({
    id: videos.id, title: chapters.title, projectTitle: series.title, projectId: series.id, channel: series.channel,
    assets: videos.assets, ytThumb: sql<string | null>`${videos.meta}->'yt'->>'thumb'`,
  }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id)).innerJoin(series, eq(chapters.seriesId, series.id))
    .where(and(visibleChannelFilter(channel), sql`(${available})`))
    .orderBy(desc(videos.updatedAt), desc(videos.id)).limit(STUDIO_PAGE_SIZE + 1).offset((page - 1) * STUDIO_PAGE_SIZE);
  return rows.map(({ assets, ...film }) => ({ ...film, links: assetLinks(film.id, assets, kind) }));
}

/** Select existing script records without loading their full text into the library. */
export async function studioScriptAssets(channel: string | null, page: number) {
  return db().select({
    id: chapters.id, title: chapters.title, status: chapters.status, projectTitle: series.title, projectId: series.id, channel: series.channel,
  }).from(chapters).innerJoin(series, eq(chapters.seriesId, series.id))
    .where(and(visibleChannelFilter(channel), sql`btrim(${chapters.content}) <> ''`))
    .orderBy(desc(chapters.updatedAt), desc(chapters.id)).limit(STUDIO_PAGE_SIZE + 1).offset((page - 1) * STUDIO_PAGE_SIZE);
}

/** Return the selected channel's failed video work for the operator inbox. */
export function studioInboxFailures(channel: string | null, page: number) {
  return db().select(filmFields).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id))
    .innerJoin(series, eq(chapters.seriesId, series.id))
    .where(and(visibleChannelFilter(channel), needsIntervention(), or(eq(videos.status, "failed"), eq(videos.uploadStatus, "failed"))))
    .orderBy(desc(videos.updatedAt), desc(videos.id))
    .limit(STUDIO_PAGE_SIZE + 1).offset((page - 1) * STUDIO_PAGE_SIZE);
}
