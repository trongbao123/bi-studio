import { SCENE_EMOTION_LABEL, SCENE_FRAMING_LABEL, SCENE_MOTION_LABEL } from "./constants/scene-label.constant";
import { SceneFraming, SceneMotion } from "./enums/SceneCamera.enum";
import { planRadioSegments } from "../../../pipeline/radio-story";
import { RadioMediaFile } from "./enums/RadioMediaFile.enum";
import { RadioEditKind } from "./enums/RadioEditKind.enum";
import { assetUrl } from "@/lib/asset-url";
import { resolveRadioChanges, type RadioEditEntry } from "./storage-types";
import type { VideoMeta } from "@/db/schema";
import type { Scene } from "@/lib/flow/progress";
import { DEFAULT_SCENERY, RADIO_SCENERY } from "../../../pipeline/constants/radio-assets.constant";
import type { RadioEditorClip, RadioEditorCue, RadioEditorModel, RadioEditorSegment, RadioTimelineSegment } from "./types";

import { lifeSceneWindows } from "./life-scene-windows";
import type { ManualSource } from "../crew/edl-draft";

/** Trường được đọc từ cùng video, không suy đoán timestamp từ nội dung chương. */
interface RadioEditorInput {
  /** Khóa video trong Studio. */
  videoId: number;
  /** Tiêu đề bản dựng hoặc tên chương chưa dựng. */
  title: string;
  /** Tên file gắn với ID GitHub Release. */
  assets: Record<string, number>;
  /** Thời lượng làm tròn trong bảng video. */
  durationSec: number | null;
  /** Mốc đoạn do pipeline ghi lúc dựng. */
  scenes: Scene[];
  /** Timeline gắn với asset cụ thể; video cũ chưa có trường này. */
  /** Nguồn EDL của video ảnh cảnh, null khi không khớp Release. */
  lifeSource?: ManualSource | null;
  radioTimeline?: VideoMeta["radioTimeline"];
  /** Câu gốc và ID bản dài mà chúng thuộc về. */
  captions?: VideoMeta["exportCaptions"];
  /** Các clip còn sẵn sàng cho lựa chọn mới. */
  clips: (RadioEditorClip & { selectable: boolean })[];
  /** Những bản nhạc được ghi công trong lượt dựng. */
  music: string[];
}

/** File media thực có trên Release mới sinh link để phát. */
function releaseMedia(recording: RadioEditorInput, file: string): string | null {
  const assetId = recording.assets[file];
  if (!assetId) return null;

  const url = assetUrl(recording.videoId, file, assetId);

  return url;
}

/** Bản cũ có cue khớp asset cho phép điều hướng, nhưng không chứng minh ID nền từng đoạn. */
function previewTimeline(recording: RadioEditorInput, cues: NonNullable<VideoMeta["exportCaptions"]>["cues"]) {
  if (!recording.assets[RadioMediaFile.Long]) {
    const plannedScene = ({ start, end, prompt, text }: Scene) => {
      const planned = RADIO_SCENERY.find(item => item.query === prompt);
      const scene = planned?.scene ?? DEFAULT_SCENERY.scene;

      return { start, end, scene, text, clipId: null, portraitFile: null };
    };
    const scenes = recording.scenes.map(plannedScene);

    return scenes;
  }
  if (!cues.length) return [];

  const seconds = Math.max(recording.durationSec ?? 0, cues.at(-1)!.end);
  const groups = planRadioSegments({ seconds, cues });
  const windows = [];
  let start = 0;
  for (const group of groups) {
    const end = start + group.seconds;

    windows.push({ start, end, scene: group.scene, text: "", clipId: null, portraitFile: null });
    start = end;
  }

  return windows;
}

/** Bản ghi phải đủ các đoạn liên tục trên trục thời gian của đúng asset. */
function boundTimeline(recording: RadioEditorInput): RadioTimelineSegment[] | null {
  const timeline = recording.radioTimeline;
  if (!timeline || timeline.assetId !== recording.assets[RadioMediaFile.Long]) return null;

  const segments = timeline.segments;
  const contiguous = (seg: RadioTimelineSegment, index: number) => {
    const expectedStart = index === 0 ? 0 : segments[index - 1].end;
    const valid = seg.start === expectedStart && Number.isFinite(seg.end) && seg.end > seg.start;

    return valid;
  };
  const complete = Array.isArray(segments) && segments.length > 0 && segments.every(contiguous);

  return complete ? segments : null;
}

/** Chỉ dùng ID nền thực tế từ timeline được ghi cùng file video. */
export function buildRadioEditorSource(recording: RadioEditorInput): RadioEditorModel {
  const sourceAssetId = recording.assets[RadioMediaFile.Long] ?? null;
  const life = recording.lifeSource !== undefined ? lifeSceneWindows({ assetId: sourceAssetId, source: recording.lifeSource, scenes: recording.scenes }) : null;
  const exportCues = recording.captions?.assetId === sourceAssetId ? recording.captions?.cues ?? [] : [];
  const confirmed = boundTimeline(recording);
  const recordedCues = life?.confirmed && recording.lifeSource ? recording.lifeSource.cues : exportCues;
  const windows = life?.windows.map(window => ({ ...window, scene: DEFAULT_SCENERY.scene, clipId: null, portraitFile: null })) ?? confirmed ?? previewTimeline(recording, recordedCues);
  const editRestriction = sourceAssetId ? "Bản xuất chưa có mốc đoạn đã xác nhận. Các đoạn xem trước được nhóm theo lời." : "Đang chờ bản dựng có mốc đoạn đã xác nhận.";
  const readOnlyReason = confirmed ? null : editRestriction;
  const clipEntries = recording.clips.map(clip => [clip.id, clip] as const);
  const indexedClips = new Map(clipEntries);
  const portraits = Object.entries(recording.assets)
    .filter(([file]) => /^radio-narrator-[\w-]+\.png$/u.test(file))
    .map(([file, id]) => ({ file, url: assetUrl(recording.videoId, file, id) }));
  const cover = releaseMedia(recording, RadioMediaFile.Cover);
  const fallbackPoster = cover ?? portraits[0]?.url ?? null;
  const segments: RadioEditorSegment[] = [];
  const cues: RadioEditorCue[] = [];
  let cursor = 0;
  for (const [index, scene] of windows.entries()) {
    const hasTimestamps = Number.isFinite(scene.start) && Number.isFinite(scene.end) && scene.end > scene.start;
    if (!hasTimestamps) continue;

    const { clipId, portraitFile } = scene;
    const clip = clipId === null ? undefined : indexedClips.get(clipId);
    const file = life?.windows[index]?.file;
    const posterUrl = file ? releaseMedia(recording, file) : clip?.posterUrl || fallbackPoster;
    const firstCue = cues.length;

    while (cursor < recordedCues.length && recordedCues[cursor].start < scene.end) {
      const cue = recordedCues[cursor];
      if (cue.start >= scene.start && cue.end > cue.start) {
        cues.push({ index: cursor, segmentIndex: index, start: cue.start, end: cue.end, text: cue.text, speechText: cue.text });
      }
      cursor++;
    }
    const previewText = "text" in scene && typeof scene.text === "string" ? scene.text : "";
    const firstLine = cues[firstCue]?.text ?? previewText;
    const emotion = life?.confirmed ? recording.lifeSource?.edl.shots[index]?.emotion : undefined;
    const sceneLabel = emotion && SCENE_EMOTION_LABEL[emotion];
    const originalShot = life?.confirmed ? recording.lifeSource?.edl.shots[index] : undefined;
    const imageFile = file && posterUrl ? file : portraitFile;
    segments.push({ index, start: scene.start, end: scene.end, scene: scene.scene, clipId, posterUrl, firstLine, sceneLabel, originalShot, portraitFile: imageFile, needsTts: false });
  }
  const clips = recording.clips.filter(clip => clip.selectable).map(({ id, scene, seconds, posterUrl, previewUrl }) => ({ id, scene, seconds, posterUrl, previewUrl }));
  const duration = segments.at(-1)?.end ?? recording.durationSec ?? 0;
  const videoUrl = releaseMedia(recording, RadioMediaFile.Long);
  const sealedMedia = confirmed && recording.radioTimeline?.media;
  const voiceAssets = sealedMedia || recording.assets;
  const audioUrl = releaseMedia({ ...recording, assets: voiceAssets }, RadioMediaFile.Narration);

  if (life) {
    const files = Object.entries(recording.assets).filter(([file]) => /^long-img-\d+\.(?:jpg|png|webp)$/u.test(file));
    const clockMismatch = recording.durationSec !== null && Math.abs(duration - recording.durationSec) > 1;
    const problems = [
      life.confirmed && clockMismatch && "Thời lượng EDL lệch bản dài",
      !videoUrl && "Thiếu long.mp4", !audioUrl && "Thiếu narration.m4a",
      !life.confirmed && "Thiếu EDL khớp bản xuất", !recordedCues.length && "Thiếu phụ đề theo câu",
    ];
    const reason = problems.filter(Boolean).join(" · ");
    const images = files.map(([file, id]) => ({ file, url: assetUrl(recording.videoId, file, id) }));
    const effects = life.confirmed ? recording.lifeSource?.edl.sfx : [];
    const previewDuration = recording.durationSec ?? duration;
    const sceneModel = {
      lifeScenes: true, effects, editable: !reason, readOnlyReason: reason || null,
      videoId: recording.videoId, title: recording.title, music: recording.music,
      duration: life.confirmed ? duration : previewDuration, clips: [], segments, cues,
      portraits: images, videoUrl, audioUrl, sourceAssetId, currentAssetId: sourceAssetId,
    };

    return sceneModel;
  }
  return { editable: confirmed !== null, readOnlyReason, videoId: recording.videoId, title: recording.title, music: recording.music, duration, clips, segments, cues, portraits, videoUrl, audioUrl, sourceAssetId, currentAssetId: sourceAssetId };
}

/** Hai bản cùng dùng trục thời gian và chỉ số của bản nguồn bất biến. */
interface RadioEditProjection {
  /** Timeline chưa áp các chỉnh sửa. */
  source: RadioEditorModel;
  /** Lịch sử chỉnh sửa và hoàn tác của video. */
  entries: readonly RadioEditEntry[];
  /** Revision cuối mà runner đã xuất thành công. */
  renderedRevision: number;
}

/** Hoàn tác sau lần xuất có thể yêu cầu đọc lại ngay cả khi lịch sử hiện không còn chỉnh lời. */
export function projectRadioEdits({ source, entries, renderedRevision }: RadioEditProjection): RadioEditorModel {
  const segments = source.segments.map(segment => ({ ...segment }));
  const cues = source.cues.map(cue => ({ ...cue }));
  const segmentEntries = segments.map(segment => [segment.index, segment] as const);
  const segmentByIndex = new Map(segmentEntries);
  const cueEntries = cues.map(cue => [cue.index, cue] as const);
  const cueByIndex = new Map(cueEntries);
  const clipEntries = source.clips.map(clip => [clip.id, clip] as const);
  const clips = new Map(clipEntries);
  const history = entries.filter(entry => entry.sourceAssetId === source.sourceAssetId);
  const renderedHistory = history.filter(entry => entry.revision <= renderedRevision);
  const originalSpeech = source.cues.map(cue => [cue.index, cue.speechText] as const);
  const renderedSpeech = new Map(originalSpeech);
  for (const { change } of resolveRadioChanges(renderedHistory)) {
    if (!source.lifeScenes && change.kind === RadioEditKind.Speech) renderedSpeech.set(change.cueIndex, change.text);
  }
  for (const { segmentIndex, change, revision } of resolveRadioChanges(history)) {
    const segment = segmentByIndex.get(segmentIndex);
    if (!segment) continue;

    switch (change.kind) {
      case RadioEditKind.Caption:
      case RadioEditKind.Speech: {
        const cue = cueByIndex.get(change.cueIndex);
        if (cue?.segmentIndex !== segmentIndex) break;

        cue.text = change.text;
        if (!source.lifeScenes && change.kind === RadioEditKind.Speech) cue.speechText = change.text;
        break;
      }
      case RadioEditKind.Camera: {
        const framing = Object.values(SceneFraming).find(code => code === change.framing || SCENE_FRAMING_LABEL[code] === String(change.framing));
        const motion = Object.values(SceneMotion).find(code => code === change.motion || SCENE_MOTION_LABEL[code] === String(change.motion));
        if (framing && motion) {
          segment.camera = { framing, motion };
        }
        break;
      }
      case RadioEditKind.Clip: {
        const clip = clips.get(change.clipId);

        segment.clipId = change.clipId;
        if (clip) {
          segment.scene = clip.scene;
          segment.posterUrl = clip.posterUrl;
        }
        break;
      }
      case RadioEditKind.Portrait:
        segment.portraitFile = change.assetName;
        if (source.lifeScenes) segment.posterUrl = source.portraits.find(image => image.file === change.assetName)?.url ?? segment.posterUrl;
        break;
      case RadioEditKind.Redraw: {
        const generatedFile = `radio-narrator-edit-${revision}.png`;
        const generated = source.portraits.find(portrait => portrait.file === generatedFile);
        segment.portraitFile = generated?.file ?? null;
        break;
      }
    }
  }
  const firstLines = new Set<number>();
  for (const cue of cues) {
    const segment = segmentByIndex.get(cue.segmentIndex);
    if (!segment) continue;

    if (!firstLines.has(segment.index)) {
      firstLines.add(segment.index);
      segment.firstLine = cue.text;
    }
    if (cue.speechText !== renderedSpeech.get(cue.index)) segment.needsTts = true;
  }

  return { ...source, segments, cues };
}
