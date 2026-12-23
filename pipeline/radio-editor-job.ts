import { RadioEditConflict } from "@/lib/radio-editor/storage-error";
import { RADIO_EXPORT_CONTRACT } from "@/lib/radio-editor/constants/export.constant";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { sceneCameraFilter } from "./scene-camera-filter";
import { pictureSpanArgs } from "./picture-span";
import { LIFE_PICTURE_FPS } from "./constants/life-caption.constant";
import { renderLifeSceneMotion } from "./life-scene-motion";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, crewJobs, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { channelProfile } from "@/lib/channel-profile";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { RADIO_EXPORT_WORKER, type RadioExportSnapshot } from "@/lib/radio-editor/export";
import { projectRadioEdits } from "@/lib/radio-editor/model";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
import type { RadioEditorModel, RadioEditorSegment } from "@/lib/radio-editor/types";
import { loadSecrets } from "@/lib/secrets";
import { lifeNarratorVoice } from "@/lib/story/visual-format";
import { matchesEditorFormat } from "@/lib/radio-editor/publication";
import { RADIO_PICTURE } from "./constants/radio-assets.constant";
import { RadioMediaFile } from "@/lib/radio-editor/enums/RadioMediaFile.enum";
import { LIFE_STORY_CHANNEL } from "@/lib/story/constants/visual-format.constant";
import { heldExportPatch } from "./life-meta-hold";
import { qcDecisionStatus } from "./crew/qc-outcome";
import { radioQcContext } from "./radio-qc-context";
import type { Cue } from "./text";
import { RADIO_ENCODER } from "./constants/radio-compositor.constant";
import { runUrl } from "./crew";
import { reviewFinalExport, videoQcFromRevision } from "./crew/revision";
import { ffmpeg } from "./ffmpeg";
import { drawImage } from "./images";
import { materializeRadioEditorClip } from "./radio-editor-clip";
import { renderLifeCaptionPatch, renderRadioCaptionPatch, renderRadioVideo } from "./radio-compositor";
import { radioEditorAudio } from "./radio-editor-audio";
import { radioFileExists } from "./radio-library";
import { radioPortraitPrompt } from "./radio-story";
import { downloadReleaseAsset, ensureRelease, fitForRelease, uploadAsset } from "./release";
import { buildSegments } from "@/lib/storyboard/segments";
import { buildStoryboard } from "./storyboard";
import { STILL_FPS } from "./still";
import { VIENEU_PREFIX, vieneuVoiceFor } from "./tts-vieneu";

/** Dữ liệu để dựng đúng các ảnh chân dung được duyệt trong bản nháp. */
interface PortraitInput {
  /** Đoạn đang dựng lại hình. */
  segment: RadioEditorSegment;
  /** Nội dung đã được đóng băng khi xếp hàng. */
  snapshot: RadioExportSnapshot;
  /** ID asset hiện có của video. */
  assets: Record<string, number>;
  /** Thư mục tạm riêng của lượt dựng. */
  dir: string;
  /** Release nhận các asset mới. */
  releaseId: number;
  /** Mô tả người kể theo hồ sơ của chương. */
  prompt: string;
}

/** Vẽ đúng một ảnh mỗi lệnh vẽ, tái dùng cùng asset khi một job chạy lại. */
async function narratorPortrait(portrait: PortraitInput) {
  const revision = portrait.snapshot.edits.findLast(edit => edit.segmentIndex === portrait.segment.index && edit.change.kind === RadioEditKind.Redraw)?.revision;
  const tag = `edit-${revision ?? "base"}`;
  const name = portrait.segment.portraitFile ?? `radio-narrator-${tag}.png`;
  if (!/^radio-narrator-[\w-]+\.png$/u.test(name)) {
    throw new RadioEditConflict("Ảnh người kể không thuộc bản dựng.");
  }

  const file = path.join(portrait.dir, name);
  const saved = portrait.snapshot.portraits[name] ?? portrait.snapshot.assets[name];
  if (saved) {
    if (!await radioFileExists(file)) {
      await downloadReleaseAsset(saved, file);
    }
  } else {
    if (portrait.segment.portraitFile) {
      throw new RadioEditConflict("Ảnh người kể đã chọn không còn trên Release.");
    }

    if (!revision) {
      throw new RadioEditConflict("Bản cũ thiếu chân dung gốc. Hãy chọn ảnh hoặc yêu cầu vẽ chân dung cho đoạn.");
    }

    const original = path.join(portrait.dir, `${tag}.jpg`);
    const seed = revision;
    await drawImage(portrait.prompt, original, { ...RADIO_PICTURE.portrait, seed });
    await ffmpeg(["-i", original, "-vf", RADIO_PICTURE.matte, "-frames:v", "1", file]);
    const portraitId = await uploadAsset(portrait.snapshot.source.videoId, portrait.releaseId, file);
    if (!portraitId) {
      throw new RadioEditConflict("Không lưu được chân dung trên Release.");
    }

    return { file, name, id: portraitId };
  }

  return { file, name, id: saved };
}

/** Nguồn hình khác nhau có GOP lệch mốc cắt, chuẩn hoá các khoảng liên tục trước khi ghép copy. */
interface PictureSpan {
  /** File media trong thư mục dựng. */
  file: string;
  /** Mốc đầu tính bằng giây. */
  start: number;
  /** Mốc cuối tính bằng giây. */
  end: number;
  /** Cụm hình đã được compositor tạo trong job này. */
  rendered?: boolean;
}

/** Dữ liệu ghép các khoảng trên cùng trục thời gian. */
interface PictureJoinInput {
  /** Thư mục tạm riêng của lượt dựng. */
  dir: string;
  /** Các cụm hình theo thứ tự phát. */
  spans: PictureSpan[];
  /** Soundtrack chứa giọng và nhạc. */
  mix: string;
  /** Tổng độ dài cần giữ. */
  seconds: number;
  /** Bản Chuyện đời render 30 fps; RADIO giữ 24 fps. */
  lifeScenes?: boolean;
}

/** Ghép cả cụm đoạn giữ nguyên trong một pass để tránh seek/khởi động FFmpeg từng đoạn. */
async function joinPicture(picture: PictureJoinInput) {
  const fps = picture.lifeScenes ? LIFE_PICTURE_FPS : STILL_FPS;
  const files: string[] = [];
  for (const [index, span] of picture.spans.entries()) {
    const section = path.join(picture.dir, `copy-${index}.mp4`);
    if (!span.rendered) {
      await ffmpeg(pictureSpanArgs(span, fps, section));
    }
    const chosen = span.rendered ? span.file : section;
    const name = path.basename(chosen);
    files.push(`file '${name}'`);
  }
  const list = path.join(picture.dir, "picture.txt");
  const out = path.join(picture.dir, "export.mp4");

  await writeFile(list, files.join("\n"));
  await ffmpeg(["-f", "concat", "-i", list, "-i", picture.mix, "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", String(picture.seconds), "-movflags", "+faststart", out]);

  return out;
}

/** Nguồn media cố định do bản ghi job cung cấp; không nhận đường dẫn từ client. */
interface JobRenderInput {
  /** Nội dung đã được đóng băng khi xếp hàng. */
  snapshot: RadioExportSnapshot;
  /** Release nhận các asset mới. */
  releaseId: number;
  /** ID asset hiện có của video. */
  assets: Record<string, number>;
  /** Thư mục tạm riêng của lượt dựng. */
  dir: string;
}

/** Cả hai đoạn giao với câu vắt ranh giới đều dùng nội dung mới. */
function activePictureSegments(snapshot: RadioExportSnapshot) {
  const { edits, source: model } = snapshot;
  const cues = model.cues;
  const activeIndices = edits.map(edit => edit.segmentIndex);
  const edited = new Set(activeIndices);
  for (const entry of edits) {
    const change = entry.change;
    if (change.kind !== RadioEditKind.Caption && change.kind !== RadioEditKind.Speech) {
      continue;
    }

    const cue = cues.find(item => item.index === change.cueIndex);
    if (!cue) {
      continue;
    }

    for (const segment of model.segments) {
      if (segment.start < cue.end && segment.end > cue.start) {
        edited.add(segment.index);
      }
    }
  }

  return edited;
}

/** Ảnh từ snapshot và lựa chọn máy quay của đúng cảnh. */
interface SceneImageRequest {
  /** Thư mục riêng của job. */
  dir: string;
  /** ID asset đã đóng băng. */
  snapshot: RadioExportSnapshot;
  /** Cảnh đã chiếu từ bản nháp. */
  segment: RadioEditorSegment;
}

/** Dựng lớp hình trước khi ghép các câu phụ đề giao với cảnh. */
async function renderSceneImage({ dir, snapshot, segment }: SceneImageRequest) {
  const name = segment.portraitFile;
  if (!name) {
    throw new RadioEditConflict("Thiếu ảnh cảnh gốc để thay phụ đề đã đốt vào hình.");
  }

  const seconds = segment.end - segment.start;
  const imageId = snapshot.assets[name];
  if (!imageId || !/^long-img-\d+\.(?:jpg|png|webp)$/u.test(name)) {
    throw new RadioEditConflict("Thiếu ảnh cảnh đã chọn trên Release.");
  }

  const image = path.join(dir, name);
  await downloadReleaseAsset(imageId, image);
  const still = path.join(dir, `still-${segment.index}.mp4`);
  if (!segment.camera) {
    await renderLifeSceneMotion({ dir, image, segment, seconds, out: still });

    return still;
  }

  await ffmpeg(["-loop", "1", "-i", image, "-t", String(seconds), "-vf", sceneCameraFilter(segment.camera, seconds, LIFE_PICTURE_FPS), ...RADIO_ENCODER, still]);

  return still;
}

/** Giữ đồng hồ câu gốc cho cả đoạn bị sửa và đoạn được phục hồi qua undo. */
export async function renderRadioEditorSnapshot(request: JobRenderInput) {
  const { snapshot, dir, assets, releaseId } = request;
  const model = projectRadioEdits({ source: snapshot.source, entries: snapshot.edits, renderedRevision: 0 });
  const base = path.join(dir, "base.mp4");
  const current = path.join(dir, "current.mp4");
  const dry = path.join(dir, "voice.m4a");
  const baseId = snapshot.assets[RadioMediaFile.Long];
  const voiceId = snapshot.assets[RadioMediaFile.Narration];
  if (!voiceId) {
    throw new RadioEditConflict("Release chưa có giọng kể để dựng radio.");
  }

  await downloadReleaseAsset(voiceId, dry);
  if (baseId) {
    await downloadReleaseAsset(baseId, base);
  }

  if (snapshot.currentAssetId && snapshot.currentAssetId !== baseId) {
    await downloadReleaseAsset(snapshot.currentAssetId, current);
  }

  const sourceMovie = snapshot.currentAssetId === baseId ? base : current;
  const castVoice = lifeNarratorVoice(snapshot.narratorVoice);
  const voice = vieneuVoiceFor(castVoice).replace(VIENEU_PREFIX, "");
  const mix = baseId ? base : dry;
  const audio = await radioEditorAudio({ dir, videoId: model.videoId, releaseId, assets, snapshot,
    voice, dry, mix, cues: model.cues });
  const prompt = radioPortraitPrompt();
  const channel = channelProfile(LIFE_STORY_CHANNEL).youtubeTitle ?? model.title;
  const dirty = new Set(snapshot.segments);
  const edited = activePictureSegments(snapshot);
  const indexedLines = snapshot.source.cues.map(cue => [cue.index, cue.text] as const);
  const originalLines = new Map(indexedLines);
  const generatedPortraits: Record<string, number> = {};
  const spans: PictureSpan[] = [];
  for (const segment of model.segments) {
    const { start, end, index } = segment;
    const needsPicture = !snapshot.currentAssetId || (dirty.has(index) && edited.has(index));
    if (!needsPicture) {
      const file = dirty.has(index) ? base : sourceMovie;
      const previous = spans.at(-1);
      if (previous?.file === file && previous.end === start) previous.end = end;
      else spans.push({ file, start, end });
      continue;
    }
    const out = path.join(dir, `section-${index}.mp4`);
    const seconds = end - start;
    const inSection = model.cues.filter(cue => cue.start < end && cue.end > start);
    const visualChange = snapshot.edits.some(edit => edit.segmentIndex === index &&
      [RadioEditKind.Camera, RadioEditKind.Clip, RadioEditKind.Portrait, RadioEditKind.Redraw].some(kind => kind === edit.change.kind));
    const missingLayer = !segment.portraitFile || !segment.clipId;
    const canPatchOriginal = !model.lifeScenes && baseId && !visualChange && missingLayer;
    if (canPatchOriginal) {
      const changedLines = inSection.filter(cue => originalLines.get(cue.index) !== cue.text);
      const cues = changedLines.map(cue => ({ text: cue.text, start: Math.max(0, cue.start - start), end: Math.min(seconds, cue.end - start) }));
      await renderRadioCaptionPatch({ dir, original: base, start, seconds, cues, out });
      spans.push({ file: out, start: 0, end: seconds, rendered: true });
      continue;
    }

    if (model.lifeScenes) {
      const still = await renderSceneImage({ dir, snapshot, segment });
      const cues = inSection.map(cue => ({ text: cue.text, start: Math.max(0, cue.start - start), end: Math.min(seconds, cue.end - start) }));
      await renderLifeCaptionPatch({ dir, original: still, start: 0, seconds, cues, out });
      spans.push({ file: out, start: 0, end: seconds, rendered: true });
      continue;
    }
    if (!segment.clipId) {
      throw new RadioEditConflict("Bản gốc thiếu ID nền của đoạn. Hãy chọn một clip trong thư viện.");
    }

    const clip = await materializeRadioEditorClip({ directory: dir, id: segment.clipId });
    const portrait = await narratorPortrait({ ...request, segment, prompt });
    generatedPortraits[portrait.name] = portrait.id;
    const sectionVoice = path.join(dir, `voice-${index}.m4a`);
    await ffmpeg(["-ss", String(start), "-i", audio.voice, "-vn", "-t", String(seconds), "-c:a", "aac", sectionVoice]);
    const cues = inSection.map(cue => ({
      text: cue.text, start: Math.max(0, cue.start - start), end: Math.min(seconds, cue.end - start),
    }));
    await renderRadioVideo({ dir, out, portrait: portrait.file, channel, backgrounds: [{ file: clip, seconds }], narration: { seconds, cues, audio: sectionVoice } });
    spans.push({ file: out, start: 0, end: seconds, rendered: true });
  }
  const file = await joinPicture({ dir, spans, mix: audio.mix, seconds: model.duration, lifeScenes: model.lifeScenes });

  return { file, model, voice: audio.voice, generatedPortraits };
}

/** Dữ liệu thực tế đã dùng để xuất video và ID do Release trả sau upload. */
interface FinishedRadioTimeline {
  /** Các đoạn nền và lời đã chiếu từ lịch sử. */
  model: RadioEditorModel;
  /** Các yêu cầu vẽ được runner thực hiện trong job. */
  snapshot: RadioExportSnapshot;
  /** Bản xuất đã được cất thành công. */
  assetId: number;
  /** ID các stem và chân dung đã dùng ở bản xuất. */
  media: Record<string, number>;
}

/** Ảnh vẽ mới được ghi bằng tên thật để xem lại trên Studio. */
function finishedRadioTimeline({ model, snapshot, assetId, media }: FinishedRadioTimeline) {
  const persistedSegment = ({ index, start, end, scene, clipId, portraitFile }: RadioEditorSegment) => {
    const redraw = snapshot.edits.findLast(edit => edit.segmentIndex === index && edit.change.kind === RadioEditKind.Redraw);
    const generated = redraw ? `radio-narrator-edit-${redraw.revision}.png` : null;
    const narratorFile = portraitFile ?? generated;

    return { start, end, scene, clipId, portraitFile: narratorFile };
  };
  const persistedSegments = model.segments.map(persistedSegment);

  return { assetId, segments: persistedSegments, media, narratorVoice: snapshot.narratorVoice };
}

/** Bản xuất RADIO vừa thành `long.mp4`, đủ để dựng ảnh lưới storyboard. */
interface ExportedRadio {
  /** Video nhận ảnh lưới; chỉ ghi chỉ mục khi `long.mp4` của nó vẫn là `assetId`. */
  videoId: number;
  /** Release chứa asset của video. */
  releaseId: number;
  /** File bản xuất có sẵn trên runner. */
  file: string;
  /** Asset id của bản xuất, đã là `long.mp4`. */
  assetId: number;
  /** Thư mục làm việc tạm của lượt xuất. */
  dir: string;
  /** Mô hình đoạn và cue đã dựng. */
  model: RadioEditorModel;
}

/**
 * Dựng ảnh lưới storyboard của bản xuất RADIO vừa thành `long.mp4`; lỗi chỉ cảnh báo, không ném.
 *
 * @param exported - Video, release, file bản xuất, asset mới và mô hình đoạn/cue đã dựng.
 */
async function buildExportStoryboard(exported: ExportedRadio): Promise<void> {
  const { videoId, releaseId, file, assetId, dir, model } = exported;
  const segmentBounds = model.segments.map(({ start, end }) => ({ start, end }));
  const segments = buildSegments({ cues: model.cues, bounds: segmentBounds });
  await buildStoryboard({ videoId, releaseId, videoFile: file, sourceAssetId: assetId, dir, segments });
}

interface EditorExport {
  videoId: number;
  file: string;
  duration: number;
  cues: Cue[];
  title: string;
  video: typeof videos.$inferSelect;
  snapshot: RadioExportSnapshot;
}

function reviewEditorExport({ videoId, file, duration, cues, title, video, snapshot }: EditorExport) {
  const radio = !snapshot.source.lifeScenes;
  const returnNote = video.meta?.qcReturn?.note;
  const context = radio ? radioQcContext({ title, returnNote }) : title;
  const policy = RADIO_EXPORT_CONTRACT.ownerPolicy;

  return reviewFinalExport({ videoId, file, channel: LIFE_STORY_CHANNEL, seconds: duration, cues, context, radio, policy });
}

/** Chỉ một runner nhận job; chuyển con trỏ media sau khi đối chiếu lại nguồn đã khoá. */
export async function runRadioEditorJob(jobId: number) {
  const [job] = await db().update(crewJobs).set({ status: RadioJobStatus.Running, startedAt: new Date(), runUrl: runUrl() })
    .where(and(eq(crewJobs.id, jobId), eq(crewJobs.model, RADIO_EXPORT_WORKER), eq(crewJobs.status, RadioJobStatus.Queued))).returning();
  if (!job?.videoId) {
    return;
  }

  const videoId = job.videoId;
  const snapshot = job.output as RadioExportSnapshot;
  const dir = await mkdtemp(path.join(tmpdir(), "radio-edit-"));
  try {
    await loadSecrets(true);
    const [context] = await db().select({ video: videos, chapter: chapters }).from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(eq(videos.id, videoId));
    const video = context?.video;
    const sourceChanged = (video?.assets[RadioMediaFile.Long] ?? null) !== snapshot.currentAssetId;
    const invalidSource = !video || sourceChanged || !matchesEditorFormat(video.visualFormat, snapshot.source);
    if (invalidSource) {
      throw new RadioEditConflict("Nguồn RADIO đã đổi.");
    }

    const releaseId = await ensureRelease(videoId, false);
    if (!releaseId) {
      throw new RadioEditConflict("Runner không mở được Release.");
    }

    const rendered = await renderRadioEditorSnapshot({ dir, snapshot, releaseId, assets: video.assets });
    const { duration, cues, segments, title } = rendered.model;
    const file = await fitForRelease(rendered.file, duration);
    const review = await reviewEditorExport({ videoId, file, duration, cues, title, video, snapshot });
    const token = randomUUID().replaceAll("-", "");
    const assetId = await uploadAsset(videoId, releaseId, file, `edit-export-${jobId}-${token}.mp4`);
    const voiceId = await uploadAsset(videoId, releaseId, rendered.voice, `edit-voice-${jobId}.m4a`);
    if (!assetId || !voiceId) {
      throw new RadioEditConflict("Không lưu được bản xuất lên Release.");
    }

    const verdict = videoQcFromRevision(review);
    const qc = bindExportQc({ assetId, timing: { kind: "export" }, qc: verdict });
    if (qc.decision === RADIO_EXPORT_CONTRACT.publish) {
      qc.decision = RADIO_EXPORT_CONTRACT.approval;
    }
    const clipIds = segments.flatMap(segment => segment.clipId ? [segment.clipId] : []);
    const exportCaptions = { assetId, cues: cues.map(({ start, end, text }) => ({ start, end, text })) };
    const media: Record<string, number> = { ...snapshot.assets, ...snapshot.portraits, ...rendered.generatedPortraits, [RadioMediaFile.Narration]: voiceId };
    delete media[RadioMediaFile.Long];
    const radioTimeline = finishedRadioTimeline({ model: rendered.model, snapshot, assetId, media });
    const aliases = { [RadioMediaFile.Long]: assetId, [RadioMediaFile.Narration]: voiceId };
    const timelineMeta = snapshot.source.lifeScenes ? {} : { radioTimeline };
    const revisionMeta = JSON.stringify({ exportCaptions, ...timelineMeta, editorApprovalAssetId: assetId });
    const expectedSource = snapshot.currentAssetId?.toString() ?? null;
    const eligibleVideo = and(eq(videos.id, videoId), sql`${videos.visualFormat} IS NOT DISTINCT FROM ${video.visualFormat}`,
      sql`${videos.status} not in ('rendering','published') and ${videos.uploadStatus} in ('none','failed') and ${videos.youtubeVideoId} is null`,
      sql`coalesce(${videos.meta}->>'renderPublicationPending', 'false') <> 'true'`,
      sql`(${videos.assets}->>'long.mp4') IS NOT DISTINCT FROM ${expectedSource}`);
    const held = heldExportPatch(video.meta?.metadataIssues);
    await withReservedTransaction(async connection => {
      const [owned] = await connection.select({ status: crewJobs.status }).from(crewJobs).where(eq(crewJobs.id, jobId)).for("update");
      if (owned?.status !== RadioJobStatus.Running) {
        throw new RadioEditConflict("Lượt xuất đã hết hạn.");
      }

      const [accepted] = await connection.update(videos).set({
        status: qcDecisionStatus(qc.decision), uploadStatus: "none", uploadError: null, updatedAt: new Date(), qc, radioClipIds: clipIds,
        assets: sql`${videos.assets} || ${JSON.stringify(aliases)}::jsonb`,
        meta: sql`(coalesce(${videos.meta}, '{}'::jsonb) - 'renderAutoPublishAsset' - 'renderPublicationPending') || ${revisionMeta}::jsonb`, ...held,
      }).where(eligibleVideo).returning({ id: videos.id });
      if (!accepted) {
        throw new RadioEditConflict("Nguồn hoặc trạng thái video đã đổi trước khi hoàn thành.");
      }

      await connection.update(crewJobs).set({ status: RadioJobStatus.Done, finishedAt: new Date(), summary: "Đã xuất, chờ chủ kênh duyệt.",
        output: { ...snapshot, outputAssetId: assetId } }).where(eq(crewJobs.id, jobId));
    });
    await buildExportStoryboard({ videoId, releaseId, file, assetId, dir, model: rendered.model }).catch((error: unknown) => console.warn("Storyboard bản xuất RADIO bỏ qua:", error));
  } catch (error) {
    const summary = error instanceof RadioEditConflict ? error.message : "Runner không hoàn tất bản xuất RADIO.";
    await db().update(crewJobs).set({ status: RadioJobStatus.Failed, finishedAt: new Date(), summary })
      .where(and(eq(crewJobs.id, jobId), eq(crewJobs.status, RadioJobStatus.Running)));
    const stage = error instanceof Error ? error.name : "runner";
    console.error("Lượt xuất RADIO thất bại", { jobId, stage });
    throw new RadioEditConflict(summary);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
