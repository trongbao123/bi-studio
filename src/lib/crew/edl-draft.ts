import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, series, videos } from "@/db/schema";
import { edlSchema } from "./edl";
import { legacyManualRunUrl } from "./manual-edit-lease";
import { edlEditOpSchema } from "./edl-edit";

const shotSchema = z.object({
  id: z.string(),
  start: z.number(),
  end: z.number(),
  kind: z.enum(["art", "map", "terrain", "card"]).optional(),
});

const cueSchema = z.object({ start: z.number(), end: z.number(), text: z.string() });

const sourceSchema = z.object({
  version: z.literal(1),
  assetId: z.number().int().positive(),
  channel: z.enum(["lich-su", "chuyen-doi"]),
  seconds: z.number().positive(),
  bodyOffset: z.number().nonnegative(),
  shots: z.array(shotSchema),
  cues: z.array(cueSchema),
  edl: edlSchema,
  bundle: z.object({
    iv: z.string().regex(/^[a-f0-9]{24}$/),
    tag: z.string().regex(/^[a-f0-9]{32}$/),
    parts: z.array(z.object({
      name: z.string().regex(/^edit-source-\d+-\d+\.enc$/),
      id: z.number().int().positive(),
    })).min(1),
  }).optional(),
});

export const draftSchema = z.object({
  sourceAssetId: z.number().int().positive(),
  ops: z.array(edlEditOpSchema),
});

export type ManualSource = z.infer<typeof sourceSchema>;
export type StoredEdlDraft = z.infer<typeof draftSchema>;

/** Shared setting key for locating the versioned timeline source under a video lock. */
export const edlSourceKey = (videoId: number) => `edl_source:${videoId}`;
export const edlDraftKey = (videoId: number) => `edl_draft:${videoId}`;

type SourceSelection = { stored: unknown; assetId: number | undefined; channel: string };

/** Chỉ dùng timeline đã được ghi cùng lần xuất đúng asset mà Studio đang phát. */
export function manualSourceOf({ stored, assetId, channel }: SourceSelection): ManualSource | null {
  const source = sourceSchema.safeParse(stored);
  if (!source.success || source.data.assetId !== assetId || source.data.channel !== channel) return null;
  const { shots, edl } = source.data;
  if (shots.length !== edl.shots.length || !shots.every(({ id }, index) => id === edl.shots[index]?.shotId)) return null;
  return source.data;
}

export async function saveManualSource(videoId: number, source: ManualSource): Promise<void> {
  if (!manualSourceOf({ stored: source, assetId: source.assetId, channel: source.channel })) return;
  const key = edlSourceKey(videoId);
  await db().insert(appSettings).values({ key, value: source }).onConflictDoUpdate({
    target: appSettings.key,
    set: { value: source, updatedAt: new Date() },
  });
}

/** Lấy asset, nguồn render, và nháp của cùng video. Nháp cũ có thể được lưu nhưng không được áp dụng lên asset mới. */
export async function loadManualEditorVideo(videoId: number) {
  const [video] = await db().select({
    id: videos.id,
    title: chapters.title,
    assets: videos.assets,
    qc: videos.qc,
    status: videos.status,
    runUrl: videos.runUrl,
    updatedAt: videos.updatedAt,
    meta: videos.meta,
    uploadStatus: videos.uploadStatus,
    youtubeVideoId: videos.youtubeVideoId,
    channel: series.channel,
    genre: series.genre,
  })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  if (!video) return null;

  const assetId = video.assets["long.mp4"];
  const sourceSetting = edlSourceKey(videoId);
  const draftSetting = edlDraftKey(videoId);
  const settings = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings)
    .where(inArray(appSettings.key, [sourceSetting, draftSetting]));
  const source = manualSourceOf({ stored: settings.find(({ key }) => key === sourceSetting)?.value, assetId, channel: video.channel });
  const storedDraft = draftSchema.safeParse(settings.find(({ key }) => key === draftSetting)?.value);
  const draft = storedDraft.success && storedDraft.data.sourceAssetId === source?.assetId ? storedDraft.data : null;
  const legacy = source?.bundle ? await legacyEditorJob({ videoId, assetId: source.assetId, video }) : null;
  const { meta, ...summary } = video;
  const lease = meta?.manualEditLease;
  const leaseExpired = Boolean(lease && lease.expiresAt <= Date.now());
  return { ...summary, assetId, exportCaptions: meta?.exportCaptions, source, draft: legacy && !legacy.obsolete ? legacy.draft : draft, leaseExpired, legacy };
}


type LegacyEditorJobInput = {
  videoId: number;
  assetId: number;
  video: Pick<typeof videos.$inferSelect, "meta" | "status" | "runUrl" | "updatedAt">;
};

async function legacyEditorJob({ videoId, assetId, video }: LegacyEditorJobInput) {
  if (video.meta?.manualEditLease || video.status === "published") return null;
  const [job] = await db().select().from(crewJobs).where(and(
    eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor"),
    eq(crewJobs.model, "người"), eq(crewJobs.status, "running"),
  )).orderBy(desc(crewJobs.id)).limit(1);
  if (!job) return null;
  const draft = draftSchema.safeParse(job.output);
  if (!draft.success) return null;
  const obsolete = draft.data.sourceAssetId !== assetId;
  const runUrl = legacyManualRunUrl({
    now: Date.now(), videoStatus: video.status, videoRunUrl: video.runUrl, jobRunUrl: job.runUrl,
    startedAt: job.startedAt, updatedAt: video.updatedAt, retiring: obsolete,
  });
  return runUrl ? { jobId: job.id, runUrl, draft: draft.data, obsolete } : null;
}
