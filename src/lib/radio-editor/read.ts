import { edlSourceKey, manualSourceOf } from "@/lib/crew/edl-draft";
import { isLifeStory } from "@/lib/story/life";
import { radioEditRestriction } from "./publication";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, radioClips, series, videos } from "@/db/schema";
import { RadioImportStatus } from "@/lib/radio-library-types";
import { normalizeProgress } from "@/lib/flow/progress";
import { usesRadioFormat } from "@/lib/story/visual-format";
import { longAssetIdOf } from "@/lib/video-review";
import { changedRadioSegments } from "./export-plan";
import { readRadioExportBaseline } from "./export";
import { buildRadioEditorSource, projectRadioEdits } from "./model";
import { readRadioHistory } from "./storage";
import type { RadioEditEntry } from "./storage-types";
import type { RadioEditorModel } from "./types";

/** Bản xuất mới phát từ Release hiện tại, còn hoàn tác dùng timeline của bản nguồn đã lưu. */
async function readRadioSource(videoId: number) {
  const [video] = await db().select({
    videoId: videos.id, title: chapters.title, visualFormat: videos.visualFormat,
    genre: series.genre, channel: series.channel, assets: videos.assets, meta: videos.meta,
    status: videos.status, uploadStatus: videos.uploadStatus, youtubeVideoId: videos.youtubeVideoId,
    qc: videos.qc, progress: videos.progress, durationSec: videos.durationSec,
  }).from(videos).innerJoin(chapters, eq(videos.chapterId, chapters.id))
    .innerJoin(series, eq(chapters.seriesId, series.id)).where(eq(videos.id, videoId)).limit(1);
  if (!video || !isLifeStory(video)) return null;

  const radio = usesRadioFormat({ visualFormat: video.visualFormat, series: video });

  const currentAssetId = longAssetIdOf(video.assets);
  const baselineRequest = currentAssetId === null ? null : readRadioExportBaseline(videoId, currentAssetId);
  const catalogRequest = radio ? db().select().from(radioClips).orderBy(asc(radioClips.scene), asc(radioClips.id)) : [];
  const settingsRequest = radio ? [] : db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, edlSourceKey(videoId))).limit(1);
  const [catalog, baseline, settings] = await Promise.all([catalogRequest, baselineRequest, settingsRequest]);
  const stored = settings[0]?.value;
  const assetId = currentAssetId ?? undefined;
  const clips = catalog.map(clip => ({ ...clip, selectable: !clip.disabled && clip.status === RadioImportStatus.Ready }));
  const progress = normalizeProgress(video.progress);
  const recording = {
    ...video, clips, title: video.meta?.title || video.title, scenes: progress.scenes?.long ?? [],
    lifeSource: radio ? undefined : manualSourceOf({ stored, assetId, channel: video.channel }),
    radioTimeline: radio ? video.meta?.radioTimeline : undefined, captions: video.meta?.exportCaptions, music: video.meta?.musicSources?.map(track => track.asset) ?? [],
  };
  const reviewedAssetId = video.qc?.sourceAssetId;
  const live = { ...buildRadioEditorSource(recording), reviewedAssetId };
  const restriction = radioEditRestriction(video);
  const access = restriction ? { editable: false, readOnlyReason: [live.readOnlyReason, restriction].filter(Boolean).join(" · ") } : {};
  if (!baseline) return { source: { ...live, ...access }, renderedRevision: 0 };

  const portraits = baseline.source.lifeScenes ? baseline.source.portraits : live.portraits;
  const source: RadioEditorModel = {
    ...baseline.source, ...access, reviewedAssetId, currentAssetId, title: live.title, videoUrl: live.videoUrl, audioUrl: live.audioUrl,
    clips: live.clips, portraits,
  };

  return { source, renderedRevision: baseline.revision };
}

/** Chỉ trả về timeline RADIO của đúng chương và thể loại video. */
export async function loadRadioEditorSource(videoId: number): Promise<RadioEditorModel | null> {
  const recording = await readRadioSource(videoId);

  return recording?.source ?? null;
}

/** Trang có thể truyền cùng lịch sử đang hiển thị để timeline và nút lưu dùng chung revision. */
export async function loadRadioEditor(videoId: number, entries?: readonly RadioEditEntry[]): Promise<RadioEditorModel | null> {
  const recording = await readRadioSource(videoId);
  if (!recording) return null;

  const history = entries ?? (await readRadioHistory(videoId)).entries;
  const source = recording.source;
  const sameSource = history.filter(edit => edit.sourceAssetId === source.sourceAssetId);
  if (!source.editable || !sameSource.length) return { ...source, hasExportChanges: false };

  const edited = projectRadioEdits({ ...recording, entries: sameSource });
  const dirty = changedRadioSegments({ source, entries: sameSource, afterRevision: recording.renderedRevision });

  return { ...edited, hasExportChanges: dirty.length > 0 };
}
