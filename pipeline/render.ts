// clean-scan-allow: file-length — file điều phối render có từ trước (~1.100 dòng logic); tách là việc riêng. Lệnh CLI mới đặt ở new-series.ts (seriesCommand).
import { LifePublicationField } from "@/lib/story/enums/LifePublicationField.enum";
import { keepPublishedCopy, METADATA_HOLD_NOTIFY_CHARS, metadataHold, printedCaptionPatch, withBuildCredits } from "./life-meta-hold";
import { approvedCopyOf, hasApprovedThumbnail, restoreApprovedThumbs, withApprovedCopy } from "./owner-copy";
import { LIFE_CAPTION_FIELDS } from "@/lib/story/constants/life-publication.constant";
import { LIFE_LONG_CAPTION } from "./constants/life-caption.constant";
import { IMAGE_PROGRESS_NODE, IMAGE_ARTIST_ROLE, LONG_VIDEO_PROGRESS } from "./constants/image-progress.constant";
import { channelProfile } from "@/lib/channel-profile";
import { DESCRIPTION_BYTE_LIMIT, LIFE_STORY_CHANNEL } from "@/lib/story/constants/visual-format.constant";
import { LIFE_ELDER_REWRITE_HOLD_STATUS, LIFE_ELDER_UNCLAIMED_STATUS } from "@/lib/story/constants/life-elder-rewrite.constant";
import { LifeElderRewriteState } from "@/lib/story/enums/LifeElderRewriteState.enum";
import { renderBlockingIssues } from "@/lib/story/held-chapter";
import { warnFemaleFirstPersonNarration } from "./narrator-mismatch-warning";
import { lifeElderNarrator } from "@/lib/story/life-elder";
import { LIFE_NARRATION_TEMPO, LIFE_NARRATOR, LIFE_NARRATOR_VOICE } from "@/lib/story/constants/visual-format.constant";
import { usesRadioFormat } from "@/lib/story/visual-format";
import { carryTrueLifeMeta } from "@/lib/story/true-life";
import { prepareRadioAssets } from "./radio-assets";
import { renderRadioVideo } from "./radio-compositor";
import { dropSectionPreviews, SectionPreviews } from "./section-preview";
import { AUDIO_CHAIN_VERSION, exportPeakGuard } from "./audio-limits";
import { parseRemasterArg } from "./remaster-arg";
import { parseLifeNewCount } from "./life-new-arg";
import { setWriteProgressCommand } from "@/lib/story/write-progress";
import { parseDoctorFixArg } from "./doctor-score-arg";
import { parseLifeThumbsArg } from "./life-rethumb-arg";
import { buildSegments } from "@/lib/storyboard/segments";
import { buildStoryboard, parseStoryboardArg, storyboardForVideo } from "./storyboard";
import { z } from "zod";
import { openingVariantScripts } from "./life-dialogue-hook";
import { chooseVideoTitle, directedOpeningFor, lifeHookSecondsFor } from "./life-opening-render";
import { directionForStory, directorCacheName, legacyDirectorPrefix, legacyHookHash, remapDirection, storyForHookHash, type CachedDirection } from "@/lib/story/life-director-cache";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { studioAiPaused, waitForStudioAi } from "@/lib/ai/studio-pause";
import { createHash, randomUUID } from "node:crypto";
import { enrichDescription, segmentsFromCues } from "./description";
import { playlistUrl, seriesPlaylist } from "./playlist";
import { access, copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { and, eq, getTableColumns, like, sql } from "drizzle-orm";
import { withoutRunningLegacyEdit } from "@/lib/crew/manual-edit-lease";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type Chapter, type Series, type VideoMeta, type VideoQc } from "@/db/schema";
import type { QcDecision } from "@/lib/crew/qc-score";
import { QuotaExhaustedError, textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { saveManualSource, type ManualSource } from "@/lib/crew/edl-draft";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { snapshotLifeInput } from "./manual-life-input";
import { drawImage, imagesReady } from "./images";
import { WebArtistPendingError, type WebImageRequest } from "@/lib/web-artist/web-artist";
import { clearWebArtistQueue, webArtistQueueState } from "@/lib/web-artist/queue";
import { deferForWebArtist, holdForWebArtist, prepareOrGatherWebImages, releaseWebArtistQueueAfterRender, restoreWebArtistImages, webArtistPrimary } from "./web-artist";
import { gatherWebImages } from "./web-artist-context";
import { directLifeStory, lifePacingVersion, lifePlanTag, lifeSceneTarget, lifeScenesFromDirection, type LifeDirection, type LifePacingVersion } from "@/lib/story/life-director";
import { lifeTitleOptions } from "@/lib/story/life-title";

import { getLifeMetaPlaybook } from "@/lib/story/life-meta-playbook";
import { lifeThumbPrompts, lifeThumbStyle } from "@/lib/story/life-thumb";
import { lifeThumbnailPhotoBrief } from "./life-thumb-photo";
import { lifeThumbnailCaption } from "./life-thumb-overlay";
import { renderLifeThumbnailLettering } from "./life-thumb-lettering";
import { claimRenderDir, renderDirOwner } from "./render-dir";
import { duration, escText, ffmpeg, ffmpegLog, filterPath, measureLufs, once, pool } from "./ffmpeg";
import { blastFilter, type BlastLayout, type BlastPalette } from "./thumb-blast";
import { DEFAULT_THUMB, PRIMARY_THUMB_FILE, THUMB_IDS, thumbFile, thumbSeed, type ThumbId } from "./thumb-plan";
import { Tracker } from "./progress";
import { buildClipSegment, newI2vRun, type I2vRun } from "./i2v";
import { newZImageRun, ZIMAGE_MODEL, type ZImageRun } from "./zimage";
import { sfxEvents, sfxImpactEvents, sfxTrackArgs } from "./sfx";
import { lifeBudgetExceeded, lifePassVerdict, lifeRenderStateOf, LifeScenesPendingError, MAX_RENDER_ATTEMPTS, RENDER_PROCESS_STARTED_AT, shouldDeferLifeClaim } from "./life-budget";
import { lifeMusicPlan, scoreLifeHook, renderLifeScore } from "./life-score";
import { approvedTracksByMood, isAiMusicFile, musicSourcesForFiles } from "./music-tracks";
import { settleRenderPublications } from "./render-publication";
import { claimRenderJob, dispatchNextRender } from "./render-dispatch";
import { metaPatchSql, sameHeldRevision } from "./video-meta";
import { generatedSfxTrack } from "./sfx-release";
import { episodeMuxArgs, SFX_GAIN, STILL_FPS, stillFrames, stillSegmentArgs, voiceGainDb } from "./still";
import { cleanupParallax, prepareParallax } from "./parallax";
import { PARALLAX_BUDGET, parallaxFilterGraph, parallaxInputArgs, parallaxMotionFor, parallaxWorkDir, planParallax, type ParallaxFiles } from "./parallax-plan";
import { freshInsights, loadTrends, seoHints } from "@/lib/trends";
import { loadLifePublicationContext, metaRequest, scenePrompts, scenesRequest, videoMeta } from "./prompts";
import { renderCacheTag, reviewedCopyOf, storyHashOf } from "@/lib/web-text/candidate";
import { WEB_TEXT_MODEL } from "@/lib/web-text/constants/web-text.constant";
import { isAwaitingWebText, preparedWebMeta, releaseWebTextAfterRender } from "@/lib/web-text/records";
import { heroRef } from "./hero";
import { chapterNarration } from "./narration";
import { radioQcContext } from "./radio-qc-context";
import { castChunkFile, dropStaleTts, fileSafe, MAX_TTS_CHARS, markTts, ttsChunkFile, ttsChunks } from "./tts-cache";
import { kaggleTtsEngine, prefetchKaggleTts, ttsHost, whisperAlignEnabled, withAlignedCues } from "./tts-kaggle";
import { imageCount, isEpisodeOpener, planChapterScenes, planShots } from "./episode-plan";
import { HISTORY_IVOI_VOICE, isHistoryStory } from "@/lib/story/history";
import { assertCommonWriting, ownRendererMessage } from "@/lib/football/football-story";
import { videoOwnerColumns } from "@/lib/video-owner-columns";
import { isLifeStory, LIFE_IMAGE_SECONDS, lifeLengthVariant, LIFE_MAX_IMAGES, LIFE_TTS_VOICE_FEMALE } from "@/lib/story/life";
import { OPENER_CLIPS, OPENER_SEGMENT_BUDGET } from "./i2v-plan";
import { ensureRelease, fitForRelease, restoreImages, restoreTts, savePlanCache, saveTts, uploadAsset } from "./release";
import { keepOrNextSlot } from "./schedule";
import { loadSecrets } from "@/lib/secrets";
import { loadPromptPack } from "@/lib/prompts/store";
import { genreSeeds, keywordResearch, scoreTitles } from "./vidiq";
import { AI_NOTE, optimizeMeta } from "@/lib/seo-optimize";
import { autoPublishEligible, publishToYoutube } from "./youtube";
import { PublicationStateUnrecorded } from "./youtube-publication-unrecorded";
import { YoutubeUploadClaimed } from "./youtube-upload-claimed";
import { CrewRecorder, runUrl as crewRunUrl, type CrewJobCtx, type CrewJobHandle } from "./crew";
import { compactDirectorShots } from "./crew/director-shots";
import { reviewFinalExport, videoQcFromRevision } from "./crew/revision";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { qcBlocksFinish, qcDecisionStatus, qcKeptProblems } from "./crew/qc-outcome";
import type { CrewRoleId } from "@/lib/crew/roster";

type ScenePrompt = Awaited<ReturnType<typeof scenePrompts>>[number];

/** Ghi vai của kênh chuyện đời/truyện vào crew_jobs (spec §6) — song song với Tracker cũ, không đổi hành vi render. */
const recorder = new CrewRecorder();
import { buildRenderManifest, MAX_DURATION_DRIFT_SECONDS, renderEngine, renderFallbackLocal, renderOnKaggle, shouldRenderOnKaggle } from "./render-kaggle";
import { buildTimeline, edlCacheTag, FPS, GROUP_SIZE, SHOT_SECONDS, ZOOM, planLongShots, fadesToNext, type Motion, type ShotFrame, type ShotFx } from "./render-timeline";
import { prepareRenderEdit } from "./crew/film-editor";
import { prepareCrewMedia, refineEdlForRetention, shouldPrepareCrewMedia } from "./crew/pre-render";
import type { CrewFrame } from "./crew/colorist";
import type { Grade } from "@/lib/crew/channel-style";
import { gradeFilter } from "./scene-grade";
import { clampEdl, edlSchema, shotIdOf, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { cuesForChunk, cuesForSegment, parseSilenceMids, sentences, snapToSentences, titleCardFilter, titleCardFontSize, toAss, type Cue } from "./text";
import type { SpeechTurn } from "./tts";
import { IVOI_MAX_CHARS, IVOI_PREFIX, IVOI_VOICE_FEMALE, IVOI_VOICE_MALE, IVOI_VOICES, ivoiReady, ivoiReusedCount, speakIvoi } from "./tts-ivoi";
import { narratorFor, type NarratorChoice } from "@/lib/tts/vieneu-voices";
import { loadNarrators } from "./tts-narrators";
import { VIENEU_PREFIX, VIENEU_VOICE_FEMALE, VIENEU_VOICE_HISTORY, VIENEU_VOICE_MALE, VIENEU_VOICES, speakVieneu, vieneuEnabled, vieneuVoiceFor } from "./tts-vieneu";
import { VoiceUnavailableError, narrateUsingEngines } from "./voice-engines-policy";
import { loadRecordedNarration, restoreRecordedNarration, type RecordedNarration } from "./recorded-narration";
import { exitWhenUsageSettled, recordLocalDuration, recordLocalJob } from "@/lib/ai/job-usage";
import { manualRequeueValues, planVoiceFailure, resetVoiceFailStreak, voiceFailureError } from "./voice-fail-streak";
import { cachedVoiceScript, castVoices, directScript, ivoiSegments, stripTags, type Script, type VoiceTable } from "./voice-cast";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

// Đường dẫn tương đối (ffmpeg chạy ở gốc repo): đường dẫn tuyệt đối trên Windows có "C:" làm vỡ cú pháp filter của drawtext.
const FONT_DIR = "pipeline/fonts";
export const FONT = `${FONT_DIR}/BeVietnamPro-Bold.ttf`;
/** Máy local thiếu libass/drawtext thì đặt BURN_TEXT=0 để test phần còn lại. */
export const BURN_TEXT = process.env.BURN_TEXT !== "0";
const MS_PER_SECOND = 1000;
/** Số giây (1 số lẻ) kể từ mốc `startMs` — dùng cho log `⏱ <bước> <giây>`. */
const secondsSince = (startMs: number) => ((Date.now() - startMs) / MS_PER_SECOND).toFixed(1);
/** Parallax 2.5D mặc định TẮT (bản zoompan 2× bị giật); bật bằng PARALLAX=1 khi đã có đường dựng sub-pixel mượt. */
const PARALLAX_ENABLED = process.env.PARALLAX === "1";

/** Mức chất lượng dựng của video chương thường và Short (chương nội bộ của chế độ tập dùng `buildStillVideo`, xem still.ts). */
export type Quality = { scale: number; sharpen: boolean; fps: number; vignette: boolean; crf: number; tag: string };
// tag "2e" (8/12/2026): đổi easing máy ảo → cảnh dựng sẵn với easing cũ không được dùng lại.
export const NORMAL: Quality = { scale: 2, sharpen: true, fps: FPS, vignette: true, crf: 22, tag: "2e" };

export type Narration = { audio: string; cues: Cue[]; seconds: number };

/** Kết quả AI được cache trong thư mục render: lần chạy lại (sau khi hết quota) không tốn lượt gọi lại. */
/**
 * Kết quả AI dạng JSON (prompt cảnh, kế hoạch đạo diễn…): file trong `.render/` + bản sao trong DB.
 * Cache GitHub Actions chỉ khôi phục bản MỚI NHẤT (thường là video khác) → mất file là phải trả tiền AI
 * viết lại (~30 lượt Opus/video, 7/12/2026 đốt cạn quota). Bản DB giữ qua mọi lượt chạy.
 */
async function cached<T>(file: string, make: () => Promise<T>): Promise<T> {
  const stored = await readCached<T>(file);
  if (stored !== undefined) return stored;
  const value = await make();
  await writeCached(file, value);
  return value;
}

const cacheKeyOf = (file: string) => `render_cache:${path.relative(process.cwd(), file)}`;

/** Ô tạm mỗi video một cái, để nhánh lỗi xoá được mà không cần biết phiên bản truyện/prompt. */
const PENDING_META_FILE = "meta-held.json";

/** Hai ô cache của metadata một lượt dựng. */
interface MetadataSlots {
  /** Ô cache chính, chỉ chứa bản đạt. */
  file: string;
  /** Ô tạm của lượt dựng đang dở. */
  pending: string;
  /** Dấu phiên bản truyện/prompt. */
  tag: string;
}

/**
 * Chỉ cache metadata đạt kiểm định. Bản trượt nằm ở ô tạm để lượt dựng tiếp (chờ ảnh, hết lượt AI) giữ nguyên
 * tiêu đề và prompt ảnh; ô tạm bị xoá khi xuất xong hoặc hỏng hẳn nên lần dựng lại sau viết mới.
 * Ô tạm chỉ đọc từ DB: cache `.render` của Actions có thể khôi phục file cũ đã bị xoá.
 * @param slots - Ô cache chính, ô tạm của lượt dựng đang dở và dấu phiên bản truyện/prompt.
 * @param make - Sinh metadata.
 * @returns Metadata.
 */
async function cachedMetadata<T extends { metadataIssues?: string[] }>({ file, pending, tag }: MetadataSlots, make: () => Promise<T>): Promise<T> {
  const stored = await readCached<T>(file);
  if (stored !== undefined && !stored.metadataIssues?.length) return stored;

  const unfinished = await readStored<{ tag: string; value: T }>(pending);
  if (unfinished?.tag === tag) return unfinished.value;

  const value = await make();
  const isHeld = Boolean(value.metadataIssues?.length);
  if (isHeld) {
    await writeCached(pending, { tag, value });
  } else {
    await writeCached(file, value);
  }

  return value;
}

/**
 * Xoá một ô cache cả trên đĩa lẫn DB; lỗi chỉ cảnh báo vì dọn dẹp không được làm hỏng video.
 * @param file - Ô cache.
 */
async function forgetCached(file: string): Promise<void> {
  try {
    await rm(file, { force: true });
    await db().delete(appSettings).where(eq(appSettings.key, cacheKeyOf(file)));
  } catch (error) {
    console.warn("⚠ Chưa xoá được ô metadata tạm:", error);
  }
}

/** Đọc kết quả đã lưu (đĩa trước, DB sau); `undefined` khi chưa có. Tìm thấy ở DB thì ghi lại xuống đĩa. */
async function readCached<T>(file: string): Promise<T | undefined> {
  if (await access(file).then(() => true, () => false)) return JSON.parse(await readFile(file, "utf8"));

  const stored = await readStored<T>(file);
  if (stored === undefined) return undefined;

  await writeFile(file, JSON.stringify(stored));
  return stored as T;
}

/**
 * Đọc riêng bản trong DB, không qua đĩa.
 * @param file - Ô cache.
 * @returns Giá trị đã lưu, `undefined` khi chưa có hoặc đọc lỗi.
 */
async function readStored<T>(file: string): Promise<T | undefined> {
  const stored = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, cacheKeyOf(file))).then(([row]) => row?.value, () => undefined);

  return (stored ?? undefined) as T | undefined;
}

/** Ghi kết quả xuống đĩa + DB (lỗi DB chỉ cảnh báo). */
async function writeCached<T>(file: string, value: T): Promise<void> {
  const key = cacheKeyOf(file);
  await writeFile(file, JSON.stringify(value));
  await db().insert(appSettings).values({ key, value: value as object })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: value as object, updatedAt: new Date() } })
    .catch((e) => console.warn(`⚠ Không lưu được ${key} vào DB:`, e instanceof Error ? e.message : e));
}

/**
 * Giọng đọc của `narrate` (Short/compile/episode): giọng đã có tiền tố giữ nguyên; tên cũ quy về người kể cùng giới của bộ máy
 * hiệu lực — ivoi khi `TTS_ENGINE=ivoi` tường minh và có khoá (giống `narratorEngines`), còn lại VieNeu.
 */
export function narrationVoiceFor(voice: string): string {
  const useIvoi = process.env.TTS_ENGINE === "ivoi" && ivoiReady();
  const isPrefixed = voice.startsWith(VIENEU_PREFIX) || voice.startsWith(IVOI_PREFIX);
  if (!useIvoi || isPrefixed) return vieneuVoiceFor(voice);

  const ivoiVoice = voice === LIFE_TTS_VOICE_FEMALE ? IVOI_VOICE_FEMALE : IVOI_VOICE_MALE;

  return `${IVOI_PREFIX}${ivoiVoice}`;
}

/** Đọc toàn bộ văn bản thành 1 file WAV + cue phụ đề. File cache có tên giọng: đổi giọng thì đọc lại. */
/** Hệ số tốc độ đọc (1 = giữ nguyên giọng TTS). Đo chương 19: 195 âm tiết/phút → ×1,2 ≈ 234. */
export const NARRATION_TEMPO = Number(process.env.NARRATION_TEMPO ?? 1.2);

/** `tempo`: hệ số tốc độ (chuyện đời đọc tốc độ gốc = 1 — tăng tốc nghe vội, mất cảm xúc). */
export async function narrate(text: string, dir: string, voice: string, onChunk?: (i: number, total: number) => void, cueChars = 70, tempo = NARRATION_TEMPO): Promise<Narration> {
  const chunks = ttsChunks(text);
  const spokenVoice = narrationVoiceFor(voice);
  const files = await pool(chunks, 3, async (chunk, i) => {
    const f = ttsChunkFile(dir, spokenVoice, i);
    const fast = f.replace(/\.wav$/, `-x${tempo}.wav`);
    const said = chunk.join(" ");
    // Văn bản đoạn đổi so với lần đọc trước (cache) thì đọc lại — tránh audio cũ + phụ đề chữ mới (tts-cache.ts).
    await dropStaleTts(f, [fast], said);
    await speakPrefixed(said, f, spokenVoice);
    await markTts(f, said);
    console.log(`  TTS ${i + 1}/${chunks.length}`);
    onChunk?.(i, chunks.length);
    // Kênh top cùng thể loại đọc 240–290 âm tiết/phút; giọng Gemini ~195 → tăng tốc giữ cao độ (atempo). Mốc câu đo trên bản đã tăng tốc.
    if (tempo === 1) return f;
    await once(fast, (tmp) => ffmpeg(["-i", f, "-af", `atempo=${tempo}`, "-c:a", "pcm_s16le", tmp]));
    return fast;
  });
  const cues: Cue[] = [];
  let t = 0;
  for (const [i, f] of files.entries()) {
    const d = await duration(f);
    // Khoảng lặng thật (ngắt câu của giọng đọc) để căn phụ đề + cắt cảnh; lỗi đo thì quay về ước theo ký tự.
    const pauses = parseSilenceMids(await ffmpegLog(["-i", f, "-af", "silencedetect=noise=-35dB:d=0.18", "-f", "null", "-"]).catch(() => ""));
    cues.push(...cuesForChunk(chunks[i], t, d, cueChars, pauses));
    t += d;
  }
  const list = path.join(dir, "tts.txt");
  await writeFile(list, files.map((f) => `file '${f}'`).join("\n"));
  const audio = path.join(dir, "narration.wav");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", audio]);
  return { audio, cues, seconds: t };
}

/**
 * Lọc ffmpeg chèn khoảng lặng `pauseSeconds` sau một đoạn phân vai — đổi NGƯỜI NÓI mới có khoảng lặng (TURN_GAP,
 * voice-cast.ts), KHÔNG đổi nhịp/cao độ theo cảm xúc (chủ kênh 6/12/2026 chê "ngắt rồi rề rề"; AC-1/AC-2 LIFE-VOICE-CLEAN).
 */
export const turnPauseFilter = (pauseSeconds: number) => `apad=pad_dur=${pauseSeconds}`;

/**
 * Đọc kịch bản đã phân vai (voice-cast.ts): mỗi nhóm ≤ 2 giọng là một lượt gọi TTS, tốc độ gốc. File cache đặt tên theo
 * nội dung nhóm nên sửa truyện không dùng nhầm audio cũ. Giọng không thuộc bộ máy local → `VoiceUnavailableError`.
 */
export async function narrateScript(groups: SpeechTurn[][], dir: string, narratorVoice: string, onChunk?: (i: number, total: number) => void, cueChars = 70, tempo = 1): Promise<Narration> {
  const files = await pool(groups, 3, async (g, i) => {
    const f = castChunkFile(dir, g, i);
    await speakPrefixed(g.map((t) => t.text).join(" "), f, g[0].voice);
    // Khoảng lặng sau đoạn CHỈ khi đổi người nói (pauseAfter = TURN_GAP). File gốc giữ nguyên (ivoi đã trả tiền).
    const pause = g.at(-1)!.pauseAfter ?? 0;
    if (pause > 0) {
      const rateTag = tempo === 1 ? "" : `-x${tempo}`;
      const paused = f.replace(/\.wav$/, `${rateTag}-pause${pause}.wav`);
      const pauseFilter = turnPauseFilter(pause);
      const filter = tempo === 1 ? pauseFilter : `atempo=${tempo},${pauseFilter}`;
      await once(paused, (tmp) => ffmpeg(["-i", f, "-af", filter, "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", tmp]));
      console.log(`  TTS ${i + 1}/${groups.length} (${g[0].voice}, lặng ${pause}s)`);
      onChunk?.(i, groups.length);
      return paused;
    }
    console.log(`  TTS ${i + 1}/${groups.length} (${[...new Set(g.map((t) => t.voice))].join(" + ")})`);
    onChunk?.(i, groups.length);
    if (tempo === 1) return f;
    const fast = f.replace(/\.wav$/, `-x${tempo}.wav`);
    await once(fast, (tmp) => ffmpeg(["-i", f, "-af", `atempo=${tempo}`, "-c:a", "pcm_s16le", tmp]));
    return fast;
  });
  const cues: Cue[] = [];
  let t = 0;
  for (const [i, f] of files.entries()) {
    const d = await duration(f);
    const pauses = parseSilenceMids(await ffmpegLog(["-i", f, "-af", "silencedetect=noise=-35dB:d=0.18", "-f", "null", "-"]).catch(() => ""));
    cues.push(...cuesForChunk(sentences(stripTags(groups[i].map((x) => x.text).join("\n"))), t, Math.max(0, d - (groups[i].at(-1)?.pauseAfter ?? 0)), cueChars, pauses));
    t += d;
  }
  const list = path.join(dir, "tts.txt");
  await writeFile(list, files.map((f) => `file '${f}'`).join("\n"));
  const audio = path.join(dir, "narration.wav");
  await ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", audio]);
  return { audio, cues, seconds: t };
}

/** Chia timeline thành `n` cảnh liền nhau theo cue, trả về [start, end, text]. */
export function splitScenes(cues: Cue[], n: number, total: number) {
  const span = total / n;
  const spans = snapToSentences(Array.from({ length: n }, (_, i) => ({ start: i * span, end: i === n - 1 ? total : (i + 1) * span })), cues);
  return spans.map(({ start, end }) => {
    return { start, end, text: cueTextBetween(cues, start, end) };
  });
}

/** Lời đọc (các cue chạm khoảng [start, end]) — prompt cảnh bám đúng câu đang đọc. */
export function cueTextBetween(cues: Cue[], start: number, end: number) {
  return cues.filter((c) => c.start < end && c.end > start).map((c) => c.text).join(" ");
}

/** Thể loại bộ truyện + giọng đã chọn, để suy ra giọng người dẫn. */
type NarratorPick = {
  /** Chọn bộ giọng truyện đời. */
  life: boolean;
  /** Chọn giọng tư liệu. */
  history: boolean;
  /** Preset giọng hiện tại của series. */
  voice: string;
  /** Cấu hình VieNeu theo bộ. */
  narrators?: NarratorChoice;
};

/** Một bộ máy đọc ngoài Gemini: tiền tố tên giọng, giọng người kể, bảng giọng phân vai, cỡ đoạn mỗi lượt gọi. */
/** VieNeu hỗ trợ prefetch trên Kaggle; các giọng dự phòng thực thi qua runner. */
export type TtsEngine = { name: string; prefix: string; narrator: string; voices: VoiceTable; maxChars: number; natural?: boolean };

export { fileSafe, ttsChunks };

/** Giọng người kể của một bộ máy đọc cho từng trường hợp. */
type NarratorVoices = { history: string; female: string; male: string };

/** Tên bước theo dõi tiến độ đọc lời trong Studio. */
const NARRATION_PROGRESS_STEP = "tts";

/** Ký tự tối đa mỗi dòng phụ đề: video dài / Short dọc. */
const LONG_CUE_CHARS = 70;
/** Chừa biên dưới giới hạn 5.000 ký tự/lượt của ivoi (thẻ ngừng, dấu câu thêm khi phân vai). */
const IVOI_SEGMENT_CHARS = IVOI_MAX_CHARS - 1000;

/** Giọng người kể theo thể loại và giới tính người kể. */
const pickNarrator = (history: boolean, female: boolean, v: NarratorVoices) => {
  if (history) return v.history;
  return female ? v.female : v.male;
};

/**
 * Bộ máy đọc cho MỌI kênh (chuyện đời, lịch sử, main): chỉ VieNeu local (miễn phí, chủ kênh chọn 28/11/2026). ivoi (trả tiền)
 * chỉ khi `TTS_ENGINE=ivoi` tường minh; `TTS_ENGINE=gemini` không còn bộ máy nào — KHÔNG có đường rơi sang giọng cloud.
 * Kênh chuyện đời luôn dùng ô male: người dẫn chuyện là một vai cố định, không đổi theo giới nhân vật chính.
 * @param pick - thể loại bộ truyện, giọng đã chọn và người kể VieNeu của bộ
 * @returns các bộ máy đọc theo thứ tự ưu tiên
 */
export function narratorEngines({ life, history, voice, narrators }: NarratorPick): TtsEngine[] {
  const female = !life && voice === LIFE_TTS_VOICE_FEMALE;
  const engines: TtsEngine[] = [];
  if (vieneuEnabled()) {
    const narrator = pickNarrator(history, female, {
      history: narratorFor("history", narrators, VIENEU_VOICE_HISTORY),
      female: narratorFor("female", narrators, VIENEU_VOICE_FEMALE),
      male: narratorFor("male", narrators, VIENEU_VOICE_MALE),
    });
    engines.push({ name: "VieNeu", prefix: VIENEU_PREFIX, narrator, voices: VIENEU_VOICES, maxChars: MAX_TTS_CHARS, natural: true });
  }
  const useConfiguredIvoi = ivoiReady() && process.env.TTS_ENGINE === "ivoi";
  if (useConfiguredIvoi) {
    console.warn("⚠ TTS_ENGINE=ivoi: giọng ivoi trả tiền theo ký tự, chỉ dùng khi chủ kênh chọn tường minh.");
    const narrator = pickNarrator(history, female, { history: HISTORY_IVOI_VOICE, female: IVOI_VOICE_FEMALE, male: IVOI_VOICE_MALE });
    engines.push({ name: "ivoi", prefix: IVOI_PREFIX, narrator, voices: IVOI_VOICES, maxChars: IVOI_SEGMENT_CHARS });
  }
  return engines;
}

async function lifeVoiceScript(text: string, dir: string, tag: string): Promise<Script> {
  const file = path.join(dir, `voice-script${tag}.json`);
  const stored = await readFile(file, "utf8").catch(() => null);
  const previous = stored && cachedVoiceScript(stored, text);
  if (previous) return previous;
  const script = await directScript(text);
  if (!script) throw new Error("Đạo diễn giọng chưa trả được lượt lời khớp kịch bản.");
  const partial = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(partial, JSON.stringify(script));
    await rename(partial, file);
  } finally {
    await rm(partial, { force: true });
  }
  return script;
}

/** Lượt giọng có phân vai cho cùng kịch bản trên runner và Kaggle. */
export function directedVoiceGroups(script: Script | null, engine: TtsEngine, narratorGender: "male" | "female"): SpeechTurn[][] | undefined {
  if (!script) return undefined;

  const cast = castVoices({ ...script, narrator: { gender: narratorGender, age: script.narrator.age } }, engine.voices, engine.narrator);
  return ivoiSegments(script.turns, cast, engine.maxChars).map((segment) => [{
    speaker: segment.voice, voice: engine.prefix + segment.voice, style: "", text: segment.text, pauseAfter: segment.pauseAfter,
  }]);
}

export type NarrationPrefetch = { engines: TtsEngine[]; text: string; dir: string; groups?: SpeechTurn[][] };

/**
 * TTS_HOST=kaggle|kaggle-cpu và bộ máy đầu là VieNeu đọc liền mạch → đẩy các đoạn chưa cache lên Kaggle NGAY (gọi trước bước LLM);
 * `join()` chờ + tải về cache ngay trước narrate(). Không thoả điều kiện → null (đọc local như cũ).
 */
export function prefetchNarration(o: NarrationPrefetch) {
  const host = ttsHost();
  const engine = kaggleTtsEngine(o.engines, host);
  if (!engine || host === "local") return null;
  return prefetchKaggleTts({ text: o.text, dir: o.dir, voice: `${engine.prefix}${engine.narrator}`, narrator: engine.narrator, groups: o.groups, align: !o.groups && whisperAlignEnabled() }, host);
}

/** Mã bộ máy ghi vào VideoMeta.ttsEngine; null (dữ liệu cũ, trước khi bỏ giọng cloud) = gemini. */
export function ttsEngineId(engine: Pick<TtsEngine, "name"> | null): NonNullable<VideoMeta["ttsEngine"]> {
  if (!engine) return "gemini";
  return engine.name === "VieNeu" ? "vieneu" : "ivoi";
}

/** Đọc bằng bộ máy ứng với tiền tố giọng (vieneu-/ivoi-); giọng không có tiền tố thì không có bộ máy nào đọc được. */
async function speakPrefixed(text: string, file: string, voice: string): Promise<void> {
  if (voice.startsWith(VIENEU_PREFIX)) return speakVieneu(text, file, voice.slice(VIENEU_PREFIX.length));
  if (voice.startsWith(IVOI_PREFIX)) return speakIvoi(text, file, voice.slice(IVOI_PREFIX.length));
  throw new VoiceUnavailableError(`Giọng "${voice}" không thuộc bộ máy đọc local nào`);
}
/**
 * Kịch bản cảnh của Đạo diễn (Opus ~30–45k ký tự) KHÔNG phụ thuộc câu mở: lưu theo nội dung truyện kèm chuỗi truyện đã đọc
 * (`directorCacheName`); câu mở đổi → ánh xạ số câu sang chuỗi mới (`remapDirection`), không gọi AI. Khoá cũ
 * `life-director<tag>-hook-<hash>.json` (đĩa + DB) vẫn dùng được: trùng hook hiện tại → dùng nguyên; hook khác → dựng lại chuỗi
 * truyện cũ từ các câu mở khả dĩ (khớp `hash`) rồi ánh xạ. Không ánh xạ nổi → gọi AI như trước.
 */
async function lifeDirection(o: PlanLifeScenesInput): Promise<LifeDirection> {
  const file = path.join(o.dir, directorCacheName(o.contentTag));
  const stored = await readCached<CachedDirection>(file);
  const fromStored = stored && directionForStory(stored, o.story);
  if (fromStored) {
    if (stored.story !== o.story) console.log("  Đạo diễn: câu mở đổi → ánh xạ kịch bản cảnh đã có, không gọi AI");
    return fromStored;
  }
  const legacy = await legacyDirection(o);
  if (legacy) {
    await writeCached<CachedDirection>(file, { story: o.story, direction: legacy });
    return legacy;
  }
  const direction = await directLifeStory(textProvider(), o.story, o.characterLook, o.targetScenes);
  await writeCached<CachedDirection>(file, { story: o.story, direction });
  return direction;
}

/** Kịch bản cảnh từ khoá cũ có hậu tố `-hook-<hash>` (cùng nội dung truyện) — null nếu không có hoặc không ánh xạ nổi. */
async function legacyDirection(o: PlanLifeScenesInput): Promise<LifeDirection | null> {
  const exact = await readCached<LifeDirection>(path.join(o.dir, `life-director${o.tag}.json`));
  if (exact) return exact;
  const prefix = legacyDirectorPrefix(o.contentTag);
  const dirKey = cacheKeyOf(path.join(o.dir, prefix));
  const local = (await readdir(o.dir).catch(() => [] as string[])).filter((f) => f.startsWith(prefix)).map((f) => cacheKeyOf(path.join(o.dir, f)));
  const remote = await db().select({ key: appSettings.key }).from(appSettings).where(like(appSettings.key, `${dirKey.replace(/[\\%_]/g, "\\$&")}%`)).then((rows) => rows.map((r) => r.key), () => [] as string[]);
  for (const key of new Set([...local, ...remote])) {
    const hash = legacyHookHash(key, o.contentTag);
    const previousStory = hash ? storyForHookHash(o.legacyStories(), hash) : null;
    if (!previousStory) continue;
    const old = await readCached<LifeDirection>(path.join(process.cwd(), key.slice("render_cache:".length)));
    const mapped = old && remapDirection(old, previousStory, o.story);
    if (mapped) return mapped;
  }
  return null;
}

type PlanLifeScenesInput = { dir: string; tag: string; contentTag: string; legacyStories: () => string[]; story: string; characterLook: string; narration: Narration; targetScenes: number; pacingVersion: LifePacingVersion; track: Tracker };

/**
 * Kế hoạch cảnh của đạo diễn chuyện đời (cache theo nội dung truyện — chạy lại không gọi AI lại). Lỗi (trừ hết quota) → null để
 * người gọi quay về cách chia đều cũ, không hỏng video.
 */
async function planLifeScenes(o: PlanLifeScenesInput) {
  try {
    const direction = await lifeDirection(o);
    const plan = lifeScenesFromDirection({ direction, story: o.story, cues: o.narration.cues, seconds: o.narration.seconds, maxImages: LIFE_MAX_IMAGES, pacingVersion: o.pacingVersion });
    o.track.log("agent", `Đạo diễn AI: ${plan.scenes.length} cảnh theo diễn biến, ${direction.cast.length} nhân vật, ${direction.places.length} bối cảnh cố định`);
    return plan;
  } catch (e) {
    if (e instanceof QuotaExhaustedError) throw e;
    o.track.warn("agent", `Đạo diễn AI lỗi — chia cảnh đều như cũ: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
    return null;
  }
}

type PacingChoiceInput = { dir: string; editTag: string; log: (msg: string) => void };

/**
 * Nhịp ảnh của lượt dựng này: thư mục đã có nhãn kiểu cũ + ảnh vẽ theo nhãn đó thì giữ nhịp cũ (đổi nhịp làm ảnh số i lệch cảnh,
 * phải vẽ lại); video mới dùng nhịp mới.
 */
async function choosePacingVersion(o: PacingChoiceInput): Promise<LifePacingVersion> {
  const previousTag = await readFile(path.join(o.dir, "long-plan.tag"), "utf8").catch(() => null);
  const hasImages = (await readdir(o.dir).catch(() => [] as string[])).some((f) => /^long-img-\d+\.jpg$/.test(f));
  const version = lifePacingVersion({ previousTag, legacyTag: lifePlanTag({ version: 1, editTag: o.editTag }), hasImages });
  if (version === 1) o.log("Giữ nhịp ảnh cũ cho video đang dựng dở");
  return version;
}

/**
 * Ảnh video dài đặt tên theo SỐ THỨ TỰ cảnh (`long-img-<i>.jpg`): đổi cách chia cảnh (chia đều ↔ đạo diễn) thì ảnh cũ số i
 * không còn là cảnh i → xoá để vẽ lại cho khớp. Cùng cách chia thì giữ (truyện sửa nhẹ vẫn dùng lại ảnh như chủ kênh chốt).
 * Trả `true` khi vừa đổi kế hoạch (ảnh local đã bị xoá) — người gọi phải dọn nốt ảnh cũ trên release.
 */
export async function matchImagesToPlan(dir: string, plan: string, log: (msg: string) => void): Promise<boolean> {
  const markFile = path.join(dir, "long-plan.tag");
  const previous = await readFile(markFile, "utf8").catch(() => null);
  // Chưa có nhãn = ảnh từ trước khi có nhãn này (luôn là chia đều) → sang đạo diễn cũng phải vẽ lại.
  const planChanged = previous !== plan && (previous !== null || plan !== "split");
  if (planChanged) {
    const stale = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^long-(img-\d+\.jpg|seg|shot|group|silent|clip|i2v)/.test(f) || f === "long.mp4");
    await Promise.all(stale.map((f) => rm(path.join(dir, f), { force: true })));
    log(`Đổi cách chia cảnh (${previous ?? "split"} → ${plan}) — xoá ${stale.length} file ảnh/đoạn cũ để vẽ lại cho khớp cảnh`);
  }
  await writeFile(markFile, plan);
  return planChanged;
}

/** CLI `rerender:<id>`: chỉ video chưa lên YouTube / không đang upload (giống `rerenderAction` của Studio). */
export async function rerenderNow(videoId: number) {
  await waitForStudioAi();
  await loadSecrets(true);
  const [v] = await db().select({ status: videos.status, uploadStatus: videos.uploadStatus, ytId: videos.youtubeVideoId, ...videoOwnerColumns }).from(videos).where(eq(videos.id, videoId));
  if (!v) throw new Error(`Không có video #${videoId}`);

  assertCommonWriting(v);
  if (v.status === "published" || v.ytId) throw new Error(`Video #${videoId} đã lên YouTube — không render lại (dùng replace:).`);
  if (v.uploadStatus === "uploading") throw new Error(`Video #${videoId} đang upload YouTube — chờ xong.`);

  const [queued] = await db().update(videos).set(manualRequeueValues())
    .where(and(eq(videos.id, videoId), sql`${videos.meta}->'manualEditLease' is null`, withoutRunningLegacyEdit())).returning({ id: videos.id });
  if (!queued) throw new Error(`Video #${videoId} đang dành cho lượt dựng tay.`);
  return renderVideo(videoId, { waitIfPaused: true });
}

/** Pollinations không key có logo ở đáy ảnh → cắt 7%. Ảnh Cloudflare sạch, không cần. */
export const LOGO_CROP = process.env.CLOUDFLARE_API_TOKEN ? "" : "crop=iw:ih*0.93:0:0,";

/**
 * Vẽ ảnh cảnh `i`. Một cảnh vẽ hỏng (Codex "I can't generate the image in this turn", lỗi mạng…) không được làm hỏng
 * cả video 90 phút (#89 ngày 19/11/2026): thử lại 1 lần seed khác (gói Plus, không tốn tiền), vẫn hỏng thì dùng tạm ảnh
 * cảnh gần nhất đã có. Hết lượt (QuotaExhaustedError) thì ném ra để video chờ lượt sau.
 */
async function drawSceneSafe(o: { i: number; total: number; prompt: string; imgOf: (j: number) => string; width: number; height: number; refs?: string[]; log?: (text: string) => void }) {
  const draw = (seed: number) => drawImage(o.prompt, o.imgOf(o.i), { width: o.width, height: o.height, seed, refs: o.refs });
  try {
    return await draw(1000 + o.i * 7);
  } catch (e) {
    if (e instanceof QuotaExhaustedError || e instanceof WebArtistPendingError) throw e;
    console.warn(`  ⚠ Cảnh ${o.i} vẽ lỗi — thử lại: ${e instanceof Error ? e.message.slice(-200) : e}`);
  }
  try {
    return await draw(1000 + o.i * 7 + 1);
  } catch (e) {
    if (e instanceof QuotaExhaustedError || e instanceof WebArtistPendingError) throw e;
    const order = [...Array(o.total).keys()].filter((j) => j !== o.i).sort((a, b) => Math.abs(a - o.i) - Math.abs(b - o.i));
    for (const j of order) {
      if (!(await access(o.imgOf(j)).then(() => true, () => false))) continue;
      await copyFile(o.imgOf(j), o.imgOf(o.i));
      console.warn(`  ⚠ Cảnh ${o.i} vẫn lỗi — dùng tạm ảnh cảnh ${j}`);
      o.log?.(`Cảnh ${o.i} vẽ lỗi — dùng tạm ảnh cảnh ${j}`);
      return undefined;
    }
    throw e;
  }
}

/** Biểu thức zoompan cho một kiểu máy quay; `e` là tiến độ có easing (chậm–nhanh–chậm). `zoom`: lượng zoom tối đa của CHÍNH cảnh này (`PlannedShot.zoom`) — mặc định hằng `ZOOM`, EDL `hold` = 0 (đứng yên, không zoom/lia). */
/**
 * Easing chuyển động máy ảo: 85% tuyến tính + 15% cosine. Cosine thuần có tốc độ ≈ 0 ở hai đầu cảnh → zoompan (toạ độ
 * làm tròn theo pixel) đứng vài khung rồi nhích = "khựng hình" QC bắt (#19: 49 chỗ). Đo 6 giây/1080p: cosine 11/179 khung
 * đứng, pha này 0/179 — vẫn êm ở đầu/cuối.
 */
export const shotEase = (frames: number) => `(0.85*on/${frames}+0.15*(0.5-0.5*cos(PI*on/${frames})))`;

function motionExpr(m: Motion, frames: number, zoom: number = ZOOM) {
  const e = shotEase(frames);
  const cx = "iw/2-(iw/zoom/2)";
  const cy = "ih/2-(ih/zoom/2)";
  switch (m) {
    case "in":
      return { z: `1+${zoom}*${e}`, x: cx, y: cy };
    case "out":
      return { z: `${1 + zoom}-${zoom}*${e}`, x: cx, y: cy };
    case "left":
      return { z: String(1 + zoom), x: `(iw-iw/zoom)*${e}`, y: cy };
    case "right":
      return { z: String(1 + zoom), x: `(iw-iw/zoom)*(1-${e})`, y: cy };
    case "up":
      return { z: String(1 + zoom), x: cx, y: `(ih-ih/zoom)*(1-${e})` };
  }
}

export type { ShotFrame };
export const LIFE_FRAMES: ShotFrame[] = [
  { x: 0, y: 0, w: 1 },
  { x: 0.12, y: 0.04, w: 0.76 },
  { x: 0.22, y: 0.05, w: 0.56 },
  { x: 0.24, y: 0.06, w: 0.76 },
];
/** Chuyện đời: ~8 giây cắt 1 lần (kênh mẫu chủ kênh gửi 20/11/2026 cắt 8–9 giây; trước đây 1 ảnh đứng 75 giây → "như cứt"). */
export const LIFE_SHOT_SECONDS = 8;
/**
 * Ảnh → 1 cảnh có chuyển động máy quay. Phóng ảnh lên 2× khung ra (lanczos + làm nét) rồi mới zoompan:
 * zoompan làm tròn toạ độ theo pixel nguồn, nguồn 4K thì mỗi bước chỉ còn ½ pixel ở 1080p → hết rung.
 * Cắt 7% đáy để bỏ logo Pollinations.
 */
export async function shot(img: string, out: string, seconds: number, w: number, h: number, motion: Motion, q: Quality = NORMAL, parallax?: { files: ParallaxFiles; index: number }, frame?: ShotFrame, zoom?: number, grade?: Grade) { // clean-scan-allow: hàm dựng ffmpeg có từ trước Task 7 (đã 9 tham số); Task 7 chỉ thêm `zoom` (EDL) cuối danh sách — gộp typed parameter object là refactor ngoài phạm vi.
  const frames = Math.max(1, Math.round(seconds * q.fps));
  const up = q.scale;
  const gradePreset = grade ? gradeFilter(grade) : "";
  // Parallax 2.5D (3 lớp theo độ sâu) thay cho zoompan; lỗi dựng đồ thị → rơi về zoompan bên dưới.
  if (parallax) {
    const graph = parallaxFilterGraph({
      w, h, frames, motionFrames: frames, fps: q.fps, motion: parallaxMotionFor(parallax.index), logoCrop: LOGO_CROP,
      canvasExtra: [q.sharpen ? "unsharp=5:5:1.0" : "", gradePreset].filter(Boolean).join(",") || undefined,
    });
    try {
      await ffmpeg([
        "-i", img, ...parallaxInputArgs(parallax.files), "-frames:v", String(frames),
        "-filter_complex", graph, "-map", "[v]",
        "-c:v", "libx264", "-preset", "superfast", "-crf", "18", "-r", String(q.fps), out,
      ]);
      return;
    } catch (e) {
      console.warn("⚠ Parallax lỗi, dùng zoompan:", e instanceof Error ? e.message.slice(0, 200) : e);
    }
  }
  const { z, x, y } = motionExpr(motion, frames, zoom);
  await ffmpeg([
    "-loop", "1", "-i", img, "-t", seconds.toFixed(3),
    "-vf",
    `${LOGO_CROP}${frame && frame.w < 1 ? `crop=iw*${frame.w}:ih*${frame.w}:iw*${frame.x}:ih*${frame.y},` : ""}scale=${w * up}:${h * up}:force_original_aspect_ratio=increase:flags=${q.sharpen ? "lanczos" : "bicubic"},crop=${w * up}:${h * up}:(iw-ow)/2:(ih-oh)*0.3,${q.sharpen ? "unsharp=5:5:1.0," : ""}${gradePreset ? `${gradePreset},` : ""}` +
      `zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${w}x${h}:fps=${q.fps},format=yuv420p`,
    // File tạm (còn mã hoá lại ở bước cuối) → nén nhanh hơn, crf thấp hơn để không mất chất lượng; đỡ phút GitHub Actions.
    "-c:v", "libx264", "-preset", "superfast", "-crf", "18", "-r", String(q.fps), out,
  ]);
}

/**
 * File ASS phụ đề của MỘT đoạn (kênh top đốt phụ đề suốt video: 1 vế câu, giữa đáy khung). Mốc theo khung đã làm tròn của đoạn.
 * Không đốt chữ được (BURN_TEXT=0) hoặc đoạn không có câu nào → undefined.
 */
async function segmentSubs(dir: string, key: string, cues: Cue[], start: number, end: number, w: number, h: number) {
  if (!BURN_TEXT || !SEGMENT_SUBS) return undefined;
  const s0 = Math.round(start * STILL_FPS) / STILL_FPS;
  const s1 = Math.round(end * STILL_FPS) / STILL_FPS;
  const part = cuesForSegment(cues, s0, s1);
  if (!part.length) return undefined;
  const file = path.join(dir, `${key}-subs.ass`);
  await writeFile(file, toAss(part, { width: w, height: h, fontSize: 58, marginV: 60, karaoke: true }));
  return file;
}

/** Góc máy ảo nhiều shot/ảnh trong chương nội bộ (SHOT_CUTS=0 để tắt). */
const SHOT_CUTS = process.env.SHOT_CUTS !== "0";

/** Đốt phụ đề vào chương nội bộ (SEGMENT_SUBS=0 để tắt). */
const SEGMENT_SUBS = process.env.SEGMENT_SUBS !== "0";

/** Chương `number` có mở đầu tập kế tiếp không — theo chương cuối của tập đã ghép gần nhất (bỏ tập lỗi). */
async function episodeOpener(seriesId: number, number: number, k: number) {
  // Import động: compile.ts import render.ts → tránh vòng import lúc nạp module.
  const { seriesRows } = await import("./compile");
  const tos = (await seriesRows(seriesId)).filter((r) => r.meta?.compilation?.episode && r.status !== "failed").map((r) => r.meta!.compilation!.to);
  return isEpisodeOpener(number, tos.length ? Math.max(...tos) : 0, k);
}

type ClipShotInput = { clip: string; out: string; seconds: number; w: number; h: number; quality?: Quality; grade?: Grade };

/** Shot từ clip động: phóng lanczos lên khung, đủ `seconds` (thiếu thì giữ khung cuối), cùng thông số mã hoá với `shot`. */
export async function clipShot({ clip, out, seconds, w, h, quality: q = NORMAL, grade }: ClipShotInput) {
  const gradePreset = grade ? gradeFilter(grade) : "";
  await ffmpeg([
    "-i", clip, "-t", seconds.toFixed(3),
    "-vf", `fps=${q.fps},scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},${q.sharpen ? "unsharp=5:5:0.8," : ""}tpad=stop_mode=clone:stop_duration=${seconds},${gradePreset ? `${gradePreset},` : ""}format=yuv420p`,
    "-an", "-c:v", "libx264", "-preset", "superfast", "-crf", "18", "-r", String(q.fps), out,
  ]);
}

/** `ShotFx` (khái niệm EDL) → tên kiểu `xfade` thật của ffmpeg: `dip_black` (qua đen, Film Editor) = `fadeblack`. Export: `pipeline/life-revision.ts` dựng lại nhóm vá dùng đúng ánh xạ này. */
export function xfadeNameOf(fx: ShotFx): string {
  return fx === "dip_black" ? "fadeblack" : "fade";
}

/** Nối các cảnh bằng crossfade theo nhóm (nhóm lớn quá ffmpeg tốn RAM); giữa các nhóm là cắt thẳng. */
export async function crossfadeGroup(clips: { file: string; seconds: number; fade: number; fx: string }[], out: string) {
  if (clips.length === 1) return ffmpeg(["-i", clips[0].file, "-c", "copy", out]);
  const inputs = clips.flatMap((c) => ["-i", c.file]);
  // Cắt thẳng (EDL `cut`, fade=0): `xfade=duration=0` làm ffmpeg dừng luồng ra tại offset, bỏ mọi cảnh còn lại của
  // nhóm (#10013 hụt 22 phút) → nối bằng concat. concat/xfade đòi 2 đầu cùng timebase → nhóm có cắt thì đưa mọi
  // đầu vào + đầu ra concat về AVTB.
  const hasCut = clips.slice(1).some((c) => !(c.fade > 0));
  const src = (i: number) => (hasCut ? `[i${i}]` : `[${i}]`);
  let graph = hasCut ? clips.map((_, i) => `[${i}]settb=AVTB[i${i}];`).join("") : "";
  let offset = 0;
  let prev = src(0);
  clips.slice(0, -1).forEach((c, i) => {
    const next = clips[i + 1];
    offset += c.seconds - next.fade;
    const label = i === clips.length - 2 ? "[v]" : `[x${i}]`;
    graph += next.fade > 0
      ? `${prev}${src(i + 1)}xfade=transition=${next.fx}:duration=${next.fade}:offset=${offset.toFixed(3)}${label};`
      : `${prev}${src(i + 1)}concat=n=2:v=1:a=0,settb=AVTB${label};`;
    prev = label;
  });
  await ffmpeg([...inputs, "-filter_complex", graph.slice(0, -1), "-map", "[v]", "-c:v", "libx264", "-preset", "superfast", "-crf", "18", out]);
}

/** Độ to đích của tiếng đã trộn (giữa khoảng QC máy [-20, -11] LUFS, mức YouTube chuẩn hoá về). */
const MASTER_LUFS = -14;

/** Âm lượng nhạc nền mặc định: bài nhạc / nền ambient tự tạo. */
const MUSIC_GAIN = 0.28;
const AMBIENT_MUSIC_GAIN = 0.4;
/** Số ảnh vẽ song song khi dựng trên Kaggle (cùng mức pool shot của đường ffmpeg). */
const IMAGE_PARALLEL = 4;

type SoundtrackOptions = { dir: string; noMusic?: boolean; music?: string | null; musicGain?: number; duck?: boolean; sfx?: string | null };

/** Dữ liệu định thời của cảnh radio trước khi gửi sang Film Editor. */
type RadioTimelineInput = {
  /** Các đoạn nền theo thứ tự phát. */
  segments: Awaited<ReturnType<typeof prepareRadioAssets>>["segments"];
  /** Phụ đề có mốc thời gian từ bản thu. */
  cues: Cue[];
};

/** Mốc cảnh và nền chia sẻ một trục thời gian với giọng đọc và Film Editor. */
function radioSceneTimeline({ segments, cues }: RadioTimelineInput) {
  let start = 0;
  const scenes = [];
  for (const segment of segments) {
    const end = start + segment.seconds;
    const text = cueTextBetween(cues, start, end);
    scenes.push({ start, end, text });
    start = end;
  }

  return scenes;
}

/** Tài nguyên hình của một lượt radio, cùng soundtrack đã duyệt của video dài. */
type RadioBodyInput = SoundtrackOptions & {
  assets: Awaited<ReturnType<typeof prepareRadioAssets>>;
  channel: string;
  narration: Narration;
  previews: Pick<ConstructorParameters<typeof SectionPreviews>[0], "videoId" | "releaseId" | "track">;
};

/** Sóng âm lấy từ giọng gốc, bản phát dùng nhạc và hiệu ứng do Film Editor duyệt. */
async function renderRadioBody(radioBody: RadioBodyInput): Promise<{ out: string; appliedCrewClips?: ReadonlyMap<number, string> }> {
  const { dir, channel, narration, assets } = radioBody;
  const out = path.join(dir, "long-radio.mp4");
  const soundtrack = path.join(dir, `radio-mix-${randomUUID()}.m4a`);
  try {
    await mixSoundtrack({ ...radioBody, voiceFile: narration.audio, out: soundtrack });
    const hooks = new SectionPreviews({ ...radioBody.previews, soundtrack, dir });
    await renderRadioVideo({ ...assets, dir, channel, narration, out, soundtrack, hooks });
    return { out };
  } finally {
    await rm(soundtrack, { force: true });
  }
}

/**
 * Đồ thị trộn tiếng: giọng (input `voice`) + nhạc nền (có ducking) + tiếng hiệu ứng. Trả các input phụ (đặt SAU input giọng),
 * đồ thị lọc (không có khi chỉ giọng) và nhãn luồng tiếng ra. Dùng chung pass cuối ffmpeg và bước trộn m4a cho Kaggle.
 */
async function soundtrackGraph(o: SoundtrackOptions, voice = 1): Promise<{ inputs: string[]; filter: string | null; label: string }> {
  // Chuẩn hoá độ to + chặn đỉnh sau amix (normalize=0 cộng thẳng → #10013 đỉnh 0.1 dBTP, -20.2 LUFS trượt QC máy [-20,-11], ≤ -1 dBTP).
  const master = `loudnorm=I=${MASTER_LUFS}:TP=-1.5:LRA=11,${exportPeakGuard()}`;
  if (o.noMusic) {
    // Không nhạc vẫn qua master chain (chỉ giọng / giọng + tiếng hiệu ứng ở SFX_GAIN).
    if (!o.sfx) return { inputs: [], filter: `[${voice}:a]${master}[a]`, label: "[a]" };
    return { inputs: ["-i", o.sfx], filter: `[${voice + 1}:a]volume=${SFX_GAIN}[sx];[${voice}:a][sx]amix=inputs=2:duration=first:normalize=0,${master}[a]`, label: "[a]" };
  }
  const music = o.music ?? (await ambientBed(o.dir));
  const gain = o.musicGain ?? (music.endsWith("ambient.wav") ? AMBIENT_MUSIC_GAIN : MUSIC_GAIN);
  // Ducking: giọng làm tín hiệu điều khiển nén nhạc (sidechain) — nhạc lùi xuống khi kể, dâng lên ở chỗ ngừng.
  const split = o.duck ? `[${voice}:a]asplit=2[v][vs];` : "";
  const bed = o.duck
    ? `[${voice + 1}:a]volume=${gain}[m0];[m0][vs]sidechaincompress=threshold=0.02:ratio=4:attack=80:release=900[m];`
    : `[${voice + 1}:a]volume=${gain}[m];`;
  const v = o.duck ? "[v]" : `[${voice}:a]`;
  const mix = o.sfx
    ? `[${voice + 2}:a]volume=${SFX_GAIN}[sx];${v}[m][sx]amix=inputs=3:duration=first:normalize=0,${master}[a]`
    : `${v}[m]amix=inputs=2:duration=first:normalize=0,${master}[a]`;
  return { inputs: ["-stream_loop", "-1", "-i", music, ...(o.sfx ? ["-i", o.sfx] : [])], filter: split + bed + mix, label: "[a]" };
}

/** Trộn giọng + nhạc + hiệu ứng thành 1 file m4a (aac 160k, đúng như pass cuối) để đẩy lên Kaggle (~110 MB/90 phút thay vì WAV ~1 GB). */
export async function mixSoundtrack(o: SoundtrackOptions & { voiceFile: string; out: string }) {
  const { inputs, filter, label } = await soundtrackGraph(o, 0);
  await once(o.out, (tmp) => ffmpeg(["-i", o.voiceFile, ...inputs, ...(filter ? ["-filter_complex", filter] : []), "-map", label, "-vn", "-c:a", "aac", "-b:a", "160k", "-f", "ipod", tmp]));
}

/** Shot Film Editor (spec §7.1) ứng với từng ảnh/scene của video dài chuyện đời — `shotIdOf(i)` theo đúng thứ tự `scenes`, khớp chỉ số ảnh mà `planLongShots` đọc lại. */
export function lifeDirectorShots(scenes: { start: number; end: number }[]): DirectorShot[] {
  return scenes.map((sc, i) => ({ id: shotIdOf(i), start: sc.start, end: sc.end }));
}

/** "EDL N shot: M qua đen, K crossfade" — vai film-editor ghi vào crew_jobs; đếm riêng `dip_black` (Editor mới chọn) và `crossfade` (mặc định kênh) như 2 hiệu ứng khác nhau, không gộp "qua đen/mờ". */
function lifeFilmEditorSummary(edl: Edl): string {
  const dipBlackCount = edl.shots.filter((shot, i) => i > 0 && shot.transitionIn.type === "dip_black").length;
  const crossfadeCount = edl.shots.filter((shot, i) => i > 0 && shot.transitionIn.type === "crossfade").length;
  return `EDL ${edl.shots.length} shot: ${dipBlackCount} qua đen, ${crossfadeCount} crossfade`;
}

/** `tag` = hậu tố nội dung truyện (như các cache `voice-script<tag>.json`…) — truyện sửa lại đổi `tag`, không đọc nhầm EDL của bản cũ. */
export type RunLifeFilmEditorInput = { scenes: { start: number; end: number }[]; cues: Cue[]; seconds: number; dir: string; tag: string; recorder: CrewRecorder; ctx: CrewJobCtx };

const MS_PER_MINUTE = 60_000;
/** EDL cache chỉ dùng lại khi mốc giây của MỖI shot lệch ≤ ngần này so với `shots` hiện tại (đạo diễn chia lại cảnh thường lệch nhiều hơn mức này). */
const EDL_CACHE_TOLERANCE_SECONDS = 0.05;

/** Gói lưu cùng EDL: dấu vết `shots` (id + mốc giây) lúc Film Editor chạy — để lần sau so khớp với `shots` hiện tại trước khi dùng lại, không chỉ tin mù vào tên file. */
type CachedLifeEdl = { completeShotCoverage: true; shots: Pick<DirectorShot, "id" | "start" | "end">[]; edl: Edl };

/** `shots` lưu trong cache có khớp 1-1 (đúng id, mốc giây lệch ≤ `EDL_CACHE_TOLERANCE_SECONDS`) với `shots` hiện tại không — đạo diễn chia lại cảnh (truyện sửa nhẹ nhưng vẫn cùng `tag`, hoặc đổi cách chia) thì KHÔNG khớp. */
function shotsMatchCache(cached: Pick<DirectorShot, "id" | "start" | "end">[], current: DirectorShot[]): boolean {
  if (cached.length !== current.length) return false;
  return cached.every((shot, i) => {
    const matching = current[i];
    return shot.id === matching.id && Math.abs(shot.start - matching.start) <= EDL_CACHE_TOLERANCE_SECONDS && Math.abs(shot.end - matching.end) <= EDL_CACHE_TOLERANCE_SECONDS;
  });
}

/**
 * EDL đã lưu từ lần chạy trước (`<dir>/edl<tag>.json`) — đọc lại thay vì gọi AI lại, để một lần render bị huỷ/
 * chạy lại không đổi EDL giữa chừng (khác bản dựng CPU cache theo `vtag`/`edlCacheTag`). CHỈ dùng khi `shots`
 * lưu trong cache khớp `shots` hiện tại (`shotsMatchCache`) — tên file theo `tag` (nội dung truyện) đã lọc hầu
 * hết trường hợp sai, nhưng đạo diễn AI có thể chia lại số cảnh/mốc giây khác dù truyện không đổi (vd chạy lại
 * sau khi đổi mô hình đạo diễn) nên vẫn so khớp thêm. EDL đọc được còn validate qua `clampEdl`/`edlSchema` —
 * file hỏng/sai hình dạng (can thiệp tay, version cũ) → bỏ cache, gọi AI lại, không dùng y nguyên dữ liệu rác.
 */
async function cachedLifeEdl(file: string, shots: DirectorShot[], seconds: number): Promise<Edl | null> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as Partial<CachedLifeEdl>;
    if (parsed.completeShotCoverage !== true || !parsed.shots || !parsed.edl || !shotsMatchCache(parsed.shots, shots)) return null;
    const cached = edlSchema.safeParse(parsed.edl);
    if (!cached.success || cached.data.shots.length !== shots.length || cached.data.shots.some((shot, i) => shot.shotId !== shots[i].id)) return null;
    return clampEdl(cached.data, shots, "chuyen-doi", seconds).edl;
  } catch {
    return null;
  }
}

export async function runLifeFilmEditor({ scenes, cues, seconds, dir, tag, recorder, ctx }: RunLifeFilmEditorInput): Promise<Edl> {
  const shots = lifeDirectorShots(scenes);
  const started = performance.now();
  const file = path.join(dir, `edl${tag}.json`);
  let filmEditorJob: CrewJobHandle | undefined;
  try {
    filmEditorJob = await recorder.start("film-editor", ctx);
    const reused = await cachedLifeEdl(file, shots, seconds);
    if (reused) {
      await filmEditorJob.done({ summary: "Dùng lại EDL đã lưu từ lần chạy trước", output: reused, model: "cache" });
      return reused;
    }
    const edited = await prepareRenderEdit({ shots, cues, channel: "chuyen-doi", seconds, lessons: await lessonsFor({ role: "film-editor", channel: "chuyen-doi" }), provider: textProvider() });
    // Chỉ lưu khi mọi cửa sổ do AI dựng — EDL có phần mặc định không được thành "bản cuối", lần sau gọi AI lại.
    if (edited.complete) {
      const cachePayload: CachedLifeEdl = { completeShotCoverage: true, shots: shots.map(({ id, start, end }) => ({ id, start, end })), edl: edited.edl };
      await writeFile(file, JSON.stringify(cachePayload, null, 2));
    }
    await filmEditorJob.done({ summary: lifeFilmEditorSummary(edited.edl), output: edited.edl, model: edited.model });
    return edited.edl;
  } catch (e) {
    await filmEditorJob?.fail(e).catch(() => {});
    throw e;
  } finally {
    console.log(`⏱ film-editor: ${((performance.now() - started) / MS_PER_MINUTE).toFixed(1)} phút`);
  }
}

type BuildOptions = Parameters<typeof buildVideo>[0];

/**
 * RENDER_ENGINE=kaggle: vẽ HẾT ảnh trước → trộn tiếng m4a → Kaggle tự sinh khung bằng torch (máy quay, crossfade, eq/vignette, phụ đề) và
 * mã hoá NVENC. Không dựng từng cảnh bằng zoompan ở runner. Lỗi thì ném (buildVideo quyết định rơi về ffmpeg hay xếp hàng).
 */
type KaggleBuildRequest = { opts: BuildOptions; q: Quality; shots: ReturnType<typeof planLongShots>; draw: (i: number, img: string) => Promise<void> };

async function buildOnKaggle(o: KaggleBuildRequest): Promise<{ out: string }> {
  const { opts, q, shots, draw } = o;
  const { dir, name, narration, on } = opts;
  const out = path.join(dir, `${name}.mp4`);
  const soundtrackKeyFile = `${out}.soundtrack`;
  const soundtrackKey = JSON.stringify({ music: opts.music, sfx: opts.sfx, edit: opts.edl, shots, cues: narration.cues, quality: q });
  const previousSoundtrack = await readFile(soundtrackKeyFile, "utf8").catch(() => "");
  if (soundtrackKey === previousSoundtrack && await duration(out).then((d) => d >= narration.seconds - MAX_DURATION_DRIFT_SECONDS, () => false)) {
    on?.log?.("Dùng lại video đã xuất ở lần chạy trước");
    return { out };
  }
  const imageFile = (i: number) => path.join(dir, `${name}-img-${i}.jpg`);
  const images = [...new Set(shots.map((sh) => sh.image))];
  const drawStart = Date.now();
  await pool(images, IMAGE_PARALLEL, (i) => draw(i, imageFile(i)));
  console.log(`⏱ vẽ ảnh (${images.length} ảnh, dựng trên Kaggle) ${secondsSince(drawStart)}s`);

  on?.log?.("Trộn giọng đọc, nhạc nền (m4a) để đẩy Kaggle");
  const mixStart = Date.now();
  const audioFile = path.join(dir, `${name}-mix-a${AUDIO_CHAIN_VERSION}.m4a`);
  await rm(audioFile, { force: true });
  await mixSoundtrack({ dir, voiceFile: narration.audio, out: audioFile, noMusic: opts.noMusic, music: opts.music, musicGain: opts.musicGain, duck: opts.duck, sfx: opts.sfx });
  console.log(`⏱ trộn âm m4a ${secondsSince(mixStart)}s`);

  const text = opts.titleCard ? { text: opts.titleCard, start: opts.titleCardStart ?? 0, fontSize: titleCardFontSize(opts.titleCard, opts.w) } : undefined;
  const manifest = buildRenderManifest({
    width: opts.w, height: opts.h, timeline: buildTimeline(shots, q.fps), cues: narration.cues, burnText: BURN_TEXT,
    fontSize: opts.fontSize, marginV: opts.marginV, titleCard: text, logoCrop: LOGO_CROP ? 0.93 : 1, sharpen: q.sharpen, vignette: q.vignette, seconds: narration.seconds,
  });
  on?.log?.("Dựng video trên Kaggle GPU");
  const kaggleStart = Date.now();
  await rm(out, { force: true });
  const outcome = await renderOnKaggle({
    dir, out, manifest, seconds: narration.seconds, audioFile, fontFile: FONT, log: on?.log,
    imageFiles: new Map(images.map((i) => [i, imageFile(i)])),
  });
  await writeFile(soundtrackKeyFile, soundtrackKey);
  console.log(`⏱ Kaggle dựng ${secondsSince(kaggleStart)}s · ${(outcome.gpuSeconds / 60).toFixed(1)} phút kernel · ${outcome.megabytes.toFixed(0)} MB · lệch ${outcome.drift.toFixed(2)}s`);
  for (let k = 0; k < shots.length; k++) on?.shot?.();
  return { out };
}

const VIDEO_SHOT_POOL_SIZE = 4;

export async function buildVideo(opts: { // clean-scan-allow: hàm điều phối dựng video có từ trước (~125 dòng); P0 chỉ thêm log ⏱, tách là việc riêng
  dir: string; name: string; narration: Narration; music?: string | null; prompts: ScenePrompt[]; scenes: { start: number; end: number }[];
  w: number; h: number; imgW: number; imgH: number; fontSize: number; marginV: number; titleCard?: string;
  /** Giây bắt đầu hiện thẻ tên truyện (mặc định 0 = đầu video; intro đặt ở cuối để mở vào chương 1). */
  titleCardStart?: number;
  /** Track tiếng hiệu ứng dài bằng video (sfx.ts) — intro dùng để đập theo nhịp cắt. */
  sfx?: string | null;
  /** Short: chữ lớn 2 giây đầu để giữ người lướt; thanh tiến độ mảnh trên đỉnh. */
  hook?: string; progressBar?: boolean;
  /** Clip động theo chỉ số ảnh (đoạn mở đầu): shot của ảnh có clip dùng clip thay ảnh tĩnh + máy quay. */
  clips?: Map<number, string>;
  /** Ảnh mẫu nam chính (hero.ts): cảnh có `hero` vẽ kèm làm tham chiếu. */
  heroRef?: string | null;
  /** Mặc định NORMAL. */
  quality?: Quality;
  /** Không nhạc nền, chỉ giọng (+ hiệu ứng nếu có). */
  noMusic?: boolean;
  /** Độ dài 1 shot (mặc định SHOT_SECONDS) và khung máy ảo xoay vòng trên cùng 1 ảnh (chuyện đời). */
  shotSeconds?: number;
  frames?: ShotFrame[];
  /** Bản dựng Film Editor (spec §7.1, chuyện đời) — có thì máy quay/chuyển cảnh của shot đầu mỗi ảnh theo EDL thay `MOTIONS`/`FADE`. */
  edl?: Edl;
  prepareCrew?: (frames: CrewFrame[]) => Promise<{ edl: Edl; clips: Map<number, string> }>;
  /** Trả `true` khi lượt dựng đã hết ngân sách thời gian: dừng êm trước cảnh kế (ném `LifeScenesPendingError`), cảnh đã dựng nằm trong cache. */
  pauseWhen?: () => boolean;
  imageLessons?: string;
  /** Âm lượng nhạc (mặc định 0,28). `duck`: nhạc tự hạ khi có giọng đọc, lên lại ở khoảng lặng (kể chuyện cảm xúc). */
  musicGain?: number;
  duck?: boolean;
  /** Báo tiến độ cho màn flow: ảnh vẽ xong (lần đầu), tổng số shot, từng shot xong, việc ghép. */
  on?: { image?: (i: number, file: string, model?: string) => Promise<void>; imageFailure?: (index: number, error: unknown) => void; shots?: (n: number) => void; shot?: () => void; log?: (text: string) => void };
}): Promise<{ out: string; appliedCrewClips?: ReadonlyMap<number, string> }> {
  const { dir, name, narration, prompts, scenes, w, h, on } = opts;
  const q = opts.quality ?? NORMAL;
  // Mỗi ảnh chỉ vẽ một lần dù nhiều shot dùng chung (các shot chạy song song).
  const drawn = new Map<number, Promise<void>>();
  // Cộng dồn thời gian chờ vẽ ảnh (ảnh vẽ song song nên tổng có thể vượt thời gian thực) — số liệu P0 cho kế hoạch GPU.
  let drawWaitMs = 0;
  const draw = (i: number, img: string) => {
    if (!drawn.has(i)) {
      drawn.set(i, (async () => {
        const refs = opts.heroRef && prompts[i].hero ? [opts.heroRef] : undefined;
        const imgOf = (j: number) => path.join(dir, `${name}-img-${j}.jpg`);
        const drawStart = Date.now();
        const prompt = withCrewLessons({ text: prompts[i].prompt, lessons: opts.imageLessons ?? "" });
        const model = await drawSceneSafe({ i, total: prompts.length, prompt, imgOf, width: opts.imgW, height: opts.imgH, refs, log: on?.log }).catch((error: unknown) => {
          on?.imageFailure?.(i, error);
          throw error;
        });
        drawWaitMs += Date.now() - drawStart;
        await on?.image?.(i, img, model);
      })());
    }
    return drawn.get(i)!;
  };
  if (opts.prepareCrew) {
    const frames = scenes.map((_, index) => ({ shotId: shotIdOf(index), jpg: path.join(dir, `${name}-img-${index}.jpg`) }));
    await pool(frames, VIDEO_SHOT_POOL_SIZE, ({ jpg }, index) => draw(index, jpg));
    const prepared = await opts.prepareCrew(frames);
    opts = { ...opts, edl: prepared.edl, clips: prepared.clips };
  }
  // Mỗi ảnh (1 scene) tách thành nhiều cảnh ~10s với kiểu máy quay khác nhau.
  const shots = planLongShots({ scenes, actions: prompts.map((p) => Boolean(p.action)), shotSeconds: opts.shotSeconds, frames: opts.frames, edl: opts.edl });
  on?.shots?.(shots.length);
  // Tên file dựng khác khi cắt kiểu khung máy ảo → cache .render của bản cũ (1 ảnh 75 giây) không bị dùng lại.
  // EDL đổi (vòng sửa, Film Editor chạy lại) phải đổi tên file dựng, không `once()` sẽ dùng lại clip CPU cũ (máy quay/chuyển cảnh của EDL trước) — xem `edlCacheTag`.
  const vtag = `${opts.frames ? `-f${opts.shotSeconds ?? SHOT_SECONDS}` : ""}${edlCacheTag(opts.edl)}`;
  const GROUP = GROUP_SIZE;
  const kaggleGate = { engine: renderEngine(), parallax: PARALLAX_ENABLED, hasClips: Boolean(opts.clips?.size), seconds: narration.seconds, hook: Boolean(opts.hook), progressBar: Boolean(opts.progressBar) };
  if (shouldRenderOnKaggle(kaggleGate)) {
    try {
      return await buildOnKaggle({ opts, q, shots, draw });
    } catch (e) {
      if (e instanceof QuotaExhaustedError || e instanceof WebArtistPendingError) throw e;
      const reason = e instanceof Error ? e.message : String(e);
      if (!renderFallbackLocal()) throw new QuotaExhaustedError(`Dựng video trên Kaggle chưa được (${reason}) — chờ lượt sau, ảnh + giọng đã giữ trong cache.`);
      console.warn(`⚠ Dựng trên Kaggle lỗi (${reason}) — dựng bằng ffmpeg tại chỗ`);
      on?.log?.(`Kaggle lỗi (${reason.slice(0, 120)}) — dựng tại chỗ`);
    }
  }
  // Dọn file dựng kiểu cũ (trước khi có shot2/group2/silent2) để cache .render không phình.
  const old = new RegExp(`^${name}-(shot-\\d+|group-\\d+|silent)\\.mp4$`);
  for (const f of await readdir(dir).catch(() => [] as string[])) if (old.test(f)) await rm(path.join(dir, f), { force: true });
  // Parallax: mỗi ảnh chuẩn bị mặt nạ 1 lần dù nhiều shot dùng chung; null (lỗi/tắt) → shot dùng zoompan.
  const prepared = new Map<number, Promise<ParallaxFiles | null>>();
  const parallaxFor = (i: number, img: string) => {
    if (!PARALLAX_ENABLED) return Promise.resolve(null);
    if (!prepared.has(i)) prepared.set(i, prepareParallax({ img, workDir: parallaxWorkDir(img), w, h, logoCrop: LOGO_CROP }));
    return prepared.get(i)!;
  };
  const shotsStart = Date.now();
  const appliedCrewClips = new Map<number, string>();
  const appliedClipDigests = new Map<number, string>();
  let shotsDone = 0;
  // Chỉ gọi ngay trước việc ffmpeg thật của một cảnh chưa dựng — cảnh đã có trong cache không bị tính là điểm dừng.
  const pauseIfOverBudget = () => {
    if (opts.pauseWhen?.()) throw new LifeScenesPendingError(shotsDone, shots.length);
  };
  const files = await pool(shots, VIDEO_SHOT_POOL_SIZE, async (sh, j) => {
    const img = path.join(dir, `${name}-img-${sh.image}.jpg`);
    await draw(sh.image, img);
    const px = await parallaxFor(sh.image, img);
    // Cảnh nào sẽ crossfade với cảnh sau thì kéo dài thêm FADE để tổng thời lượng vẫn khớp giọng đọc.
    const fadesNext = fadesToNext(j, shots.length);
    const seconds = sh.seconds + (fadesNext ? shots[j + 1].fade : 0);
    // "shot2": đổi tên khi đổi cách mã hoá để không trộn file cũ; once() → job bị huỷ chạy lại thì bỏ qua cảnh đã dựng.
    const shotName = `${name}-shot${q.tag}${vtag}-${String(j).padStart(3, "0")}`;
    const clip = opts.prepareCrew && sh.k !== 0 ? undefined : opts.clips?.get(sh.image);
    const parallaxArg = px ? { files: px, index: sh.image + sh.k } : undefined;
    const stillFile = path.join(dir, `${shotName}.mp4`);
    let file = stillFile;
    if (clip) {
      try {
        const digest = opts.prepareCrew ? createHash("sha256").update(await readFile(clip)).digest("hex") : "";
        const motionFile = digest ? path.join(dir, `${shotName}-${digest}.mp4`) : stillFile;
        await once(motionFile, (out) => { pauseIfOverBudget(); return clipShot({ clip, out, seconds, w, h, quality: q, grade: sh.grade }); });
        file = motionFile;
        if (digest) {
          appliedCrewClips.set(sh.image, clip);
          appliedClipDigests.set(sh.image, digest);
        }
      } catch (error) {
        if (!opts.prepareCrew) throw error;
        console.warn(`⚠ Video Artist: giữ ảnh tĩnh cho ${shotIdOf(sh.image)}`, error);
      }
    }
    if (!clip || (opts.prepareCrew && file === stillFile)) {
      await once(stillFile, (out) => { pauseIfOverBudget(); return shot(img, out, seconds, w, h, sh.motion, q, parallaxArg, sh.frame, sh.zoom, sh.grade); });
    }
    if (j % 10 === 0) console.log(`  ${name} cảnh ${j + 1}/${shots.length}`);
    shotsDone++;
    on?.shot?.();
    return { file, seconds, fade: sh.fade, fx: xfadeNameOf(sh.fx) };
  });
  console.log(`⏱ vẽ ảnh (cộng dồn chờ, ${drawn.size} ảnh) ${(drawWaitMs / MS_PER_SECOND).toFixed(1)}s`);
  console.log(`⏱ dựng cảnh (pool ${shots.length} shot, gồm chờ vẽ) ${secondsSince(shotsStart)}s`);
  await Promise.all([...new Set(shots.map((sh) => sh.image))].map((i) => cleanupParallax(parallaxWorkDir(path.join(dir, `${name}-img-${i}.jpg`)))));
  on?.log?.("Ghép các cảnh (crossfade)");

  const selectedClipKeys = [...appliedClipDigests.entries()].sort(([a], [b]) => a - b);
  const mediaHash = selectedClipKeys.length ? createHash("sha256").update(JSON.stringify(selectedClipKeys)).digest("hex") : "";
  const renderedTag = mediaHash ? `${vtag}-clips${mediaHash}` : vtag;
  const crossfadeStart = Date.now();
  // Các nhóm crossfade độc lập (xfade chạy 1 luồng) → dựng song song theo số nhân CPU, giữ đúng thứ tự nhóm khi nối.
  const groupIndexes = Array.from({ length: Math.ceil(files.length / GROUP) }, (_, g) => g);
  const groups = groupIndexes.map((g) => path.join(dir, `${name}-group${q.tag}${renderedTag}-${g}.mp4`));
  await pool(groupIndexes, availableParallelism(), (g) => once(groups[g], (tmp) => crossfadeGroup(files.slice(g * GROUP, (g + 1) * GROUP), tmp)));
  console.log(`⏱ crossfade (${groups.length} nhóm) ${secondsSince(crossfadeStart)}s`);
  const list = path.join(dir, `${name}-groups.txt`);
  await writeFile(list, groups.map((c) => `file '${c}'`).join("\n"));
  const silent = path.join(dir, `${name}-silent${q.tag}${renderedTag}.mp4`);
  const concatStart = Date.now();
  await once(silent, (tmp) => ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", tmp]));
  console.log(`⏱ concat ${secondsSince(concatStart)}s`);

  const out = path.join(dir, `${name}.mp4`);
  // `cacheKey` = đúng hậu tố đổi theo nội dung dựng (`q.tag`+`vtag`, cũng dùng đặt tên các file trung gian ở
  // trên) — `${name}.mp4` không mang hậu tố này, nên chỉ so độ dài (hành vi cũ) không phân biệt được bản dựng
  // lại với EDL/khung máy khác nhưng TRÙNG số giây (review Task 11b round 1 minor).
  return { appliedCrewClips, out: await muxFinalVideo({ dir, out, narration, w, h, fontSize: opts.fontSize, marginV: opts.marginV, titleCard: opts.titleCard, titleCardStart: opts.titleCardStart, hook: opts.hook, progressBar: opts.progressBar, music: opts.music, noMusic: opts.noMusic, musicGain: opts.musicGain, duck: opts.duck, sfx: opts.sfx, quality: q, silent, cacheKey: `a${AUDIO_CHAIN_VERSION}${q.tag}${renderedTag}${opts.music ? path.basename(opts.music) : ""}${opts.sfx ? path.basename(opts.sfx) : ""}`, log: on?.log }) };
}

/** Đầu vào `muxFinalVideo` — đủ để lặp lại ĐÚNG bước cuối (grade màu điện ảnh + đốt phụ đề + trộn giọng/nhạc/hiệu ứng) của `buildVideo` trên một bản `silent` khác (vòng sửa chuyện đời, `pipeline/life-revision.ts`). */
export type MuxFinalVideoInput = {
  dir: string;
  /** Video câm (đã ghép crossfade/cắt nhóm) sẽ được tráng màu + đốt phụ đề + trộn tiếng ở đây. */
  silent: string;
  out: string;
  narration: Narration;
  w: number;
  h: number;
  fontSize: number;
  marginV: number;
  titleCard?: string;
  titleCardStart?: number;
  hook?: string;
  progressBar?: boolean;
  music?: string | null;
  noMusic?: boolean;
  musicGain?: number;
  duck?: boolean;
  sfx?: string | null;
  /** Mặc định NORMAL. */
  quality?: Quality;
  /** Đường dẫn `.ass` ghi lại — mặc định cùng tên `out` (đổi đuôi) để vòng sửa (tag riêng mỗi vòng) không ghi đè bản `.ass` vòng trước, dù nội dung lời kể giống nhau. */
  assFile?: string;
  /** Khoá nội dung (vd hash EDL/round) đi kèm `out` trong file `.key` cạnh nó — "đã xuất đủ dài" (dùng lại,
   * khỏi trộn lại) CHỈ tin khi khoá này CŨNG khớp, không chỉ tin độ dài (review Task 11b round 1 I-minor: hai
   * video khác nội dung nhưng trùng số giây — vd chạy lại cùng `dir` với EDL khác — không được lầm là "đã xuất
   * đủ", kẻo dùng nhầm bản cũ). Mọi caller đều kiểm thêm khóa soundtrack theo nguồn nhạc/giọng/hiệu ứng.
   */
  cacheKey?: string;
  log?: (text: string) => void;
};

/** Thời lượng chênh cho phép khi coi `out` đã xuất đủ (job trước bị huỷ giữa chừng, dùng lại không trộn lại). */
const FINAL_VIDEO_REUSE_TOLERANCE_SECONDS = 1.5;

/** Màu điện ảnh: tăng tương phản nhẹ, tối 4 góc (có vignette), hạt phim — dùng chung cho `muxFinalVideo` và
 * bước grade riêng từng nhóm của vòng sửa chuyện đời (`pipeline/life-revision.ts`), không định nghĩa lại. */
export function videoGradeFilter(quality: Quality): string {
  return quality.vignette ? "eq=contrast=1.05:saturation=1.08,vignette=PI/6" : "eq=contrast=1.05:saturation=1.08";
}

/** Đốt phụ đề `.ass` (BURN_TEXT=0 thì bỏ qua) — phần filter dùng chung giữa `muxFinalVideo` (cả video + title
 * card/hook) và vòng sửa chuyện đời (chỉ phụ đề, không title card/hook cho video dài). */
export function assBurnFilter(assFile: string): string {
  return BURN_TEXT ? `,ass=${filterPath(assFile)}:fontsdir=${filterPath(FONT_DIR)}` : "";
}

/** `out` đã xuất đủ dài TỪ ĐÚNG NỘI DUNG `cacheKey` (có truyền) hay chỉ cần đủ dài (không truyền, hành vi cũ)? */
async function finalVideoAlreadyBuilt(out: string, expectedSeconds: number, cacheKey: string | undefined): Promise<boolean> {
  const longEnough = await duration(out).then((d) => d >= expectedSeconds - FINAL_VIDEO_REUSE_TOLERANCE_SECONDS, () => false);
  if (!longEnough) return false;
  if (cacheKey === undefined) return true;
  return (await readFile(`${out}.key`, "utf8").catch(() => null)) === cacheKey;
}

/** Mã hoá hình pass cuối: hạt phim làm bitrate phình → chặn ~5Mbps, đủ nét cho YouTube 1080p. */
const finalVideoCodec = (crf: number) => ["-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-maxrate", "5M", "-bufsize", "10M"];

/** Video ngắn hơn ngần này giây thì encode 1 lệnh như cũ (chia đoạn không đáng). */
const SEGMENTED_MIN_SECONDS = 600;

/** Trần số đoạn song song — quá thì mỗi đoạn quá ngắn, chi phí mở/seek file lấn phần lợi. */
const MAX_FINAL_PASS_SEGMENTS = 8;

/** Số đoạn encode song song của pass cuối: `FINAL_PASS_SEGMENTS` (1 = tắt), mặc định = số nhân CPU, tối đa MAX_FINAL_PASS_SEGMENTS. */
export function finalPassSegmentCount(seconds: number, env: Record<string, string | undefined> = process.env, cpus = availableParallelism()): number {
  if (seconds < SEGMENTED_MIN_SECONDS) return 1;
  const configured = Number(env.FINAL_PASS_SEGMENTS);
  const wanted = Number.isInteger(configured) && configured > 0 ? configured : cpus;
  return Math.max(1, Math.min(wanted, MAX_FINAL_PASS_SEGMENTS));
}

/** Mốc cắt đoạn: số giây nguyên (khớp khung với mọi fps nguyên), đoạn cuối lấy phần còn lại. */
export function finalPassRanges(seconds: number, segments: number): { start: number; length: number }[] {
  const step = Math.ceil(seconds / segments);
  const ranges: { start: number; length: number }[] = [];
  for (let start = 0; start < seconds; start += step) ranges.push({ start, length: Math.min(step, seconds - start) });
  return ranges;
}

type SegmentedFinalPass = { silent: string; audio: string; vf: string; crf: number; seconds: number; segments: number; out: string };

/** Đầu vào lệnh nối đoạn pass cuối. */
type ConcatPartsInput = {
  /** File danh sách đoạn cho demuxer concat. */
  partsList: string;
  /** Tiếng đã trộn sẵn, ghép nguyên (copy). */
  audio: string;
  /** Tổng thời lượng video (giây), dùng làm trần `-t`. */
  seconds: number;
  /** File video đầu ra. */
  out: string;
};

/**
 * Dựng lệnh nối các đoạn đã encode và ghép tiếng đã trộn (copy); cắt bằng `-t` thay `-shortest` vì copy-shortest có lúc rụng khung cuối.
 * @param o - Đường dẫn vào/ra và tổng thời lượng.
 * @returns Danh sách đối số cho ffmpeg.
 */
export function concatPartsArgs(o: ConcatPartsInput): string[] {
  return ["-f", "concat", "-safe", "0", "-i", o.partsList, "-i", o.audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-t", String(o.seconds), "-movflags", "+faststart", o.out];
}

/**
 * Pass cuối chia đoạn: mỗi đoạn tự cắt từ `silent` (giữ mốc thời gian gốc bằng -copyts để phụ đề/thanh tiến độ đúng giây),
 * lọc + encode song song, rồi nối copy và ghép tiếng đã trộn sẵn (copy) — không encode lại lần hai.
 */
export async function segmentedFinalPass(o: SegmentedFinalPass): Promise<void> {
  const ranges = finalPassRanges(o.seconds, o.segments);
  const threads = String(Math.max(1, Math.floor(availableParallelism() / ranges.length)));
  const parts = ranges.map((_, i) => `${o.out}.part${i}.mp4`);
  try {
    await pool(ranges, ranges.length, ({ start, length }, i) =>
      ffmpeg([
        "-ss", String(start), "-copyts", "-i", o.silent, "-t", String(length),
        "-vf", `${o.vf},setpts=PTS-STARTPTS,format=yuv420p`,
        "-an", ...finalVideoCodec(o.crf), "-threads", threads, parts[i],
      ]),
    );
    const partsList = `${o.out}.parts.txt`;
    await writeFile(partsList, parts.map((p) => `file '${p}'`).join("\n"));
    await ffmpeg(concatPartsArgs({ partsList, audio: o.audio, seconds: o.seconds, out: o.out }));
    await rm(partsList, { force: true });
  } finally {
    await Promise.all(parts.map((p) => rm(p, { force: true })));
  }
}

/**
 * Bước cuối dựng video chuyện đời (CPU): grade màu điện ảnh + đốt phụ đề (+ title card/hook/thanh tiến độ nếu
 * có) + trộn giọng đọc/nhạc nền/hiệu ứng vào `silent` (video câm đã ghép crossfade). Tách khỏi `buildVideo` để
 * vòng sửa QC (spec §8.3) gọi lại ĐÚNG bước này khi cần — "trộn lại tiếng đã trộn sẵn" nghĩa là lặp lại chính
 * bước trộn này, không tính lại đồ thị âm thanh khác, vì giọng đọc/nhạc/ducking không đổi qua vòng sửa.
 */
export async function muxFinalVideo(o: MuxFinalVideoInput): Promise<string> {
  const q = o.quality ?? NORMAL;
  const soundtrackKey = createHash("sha256").update(JSON.stringify({
    version: AUDIO_CHAIN_VERSION, voice: o.narration.audio, music: o.music,
    noMusic: o.noMusic, gain: o.musicGain, duck: o.duck, sfx: o.sfx,
  })).digest("hex");
  const cacheKey = JSON.stringify({ render: o.cacheKey, soundtrack: soundtrackKey });
  if (await finalVideoAlreadyBuilt(o.out, o.narration.seconds, cacheKey)) {
    o.log?.("Dùng lại video đã xuất ở lần chạy trước");
    return o.out;
  }
  await rm(o.out, { force: true });
  await rm(`${o.out}.key`, { force: true });
  const ass = o.assFile ?? o.out.replace(/\.mp4$/, ".ass");
  await writeFile(ass, toAss(o.narration.cues, { width: o.w, height: o.h, fontSize: o.fontSize, marginV: o.marginV, karaoke: true }));
  const grade = videoGradeFilter(q);
  const text = BURN_TEXT
    ? assBurnFilter(ass) +
      (o.titleCard ? titleCardFilter({ text: o.titleCard, w: o.w, font: FONT, start: o.titleCardStart ?? 0 }) : "") +
      (o.hook ? hookText(o.hook, o.w) : "")
    : "";
  // Thanh tiến độ vàng mảnh trên đỉnh Short: người xem thấy còn bao lâu nên ít lướt qua.
  const progressBarFilter = o.progressBar ? `,drawbox=x=0:y=0:w='iw*t/${o.narration.seconds.toFixed(2)}':h=12:color=0xFFD23F@0.95:t=fill` : "";
  o.log?.(`Trộn giọng đọc${o.noMusic ? "" : ", nhạc nền"}${o.sfx ? ", tiếng hiệu ứng" : ""}, phụ đề`);
  const sound = { dir: o.dir, noMusic: o.noMusic, music: o.music, musicGain: o.musicGain, duck: o.duck, sfx: o.sfx };
  const vf = `${grade}${text}${progressBarFilter}`;
  const finalPassStart = Date.now();
  const segments = finalPassSegmentCount(o.narration.seconds);
  if (segments > 1) {
    // Video dài: tiếng trộn 1 lần (rẻ), hình chia đoạn encode SONG SONG (đốt phụ đề chạy 1 luồng — 1 lệnh cho cả video bỏ phí nhân CPU).
    const mixed = o.out.replace(/\.mp4$/, `-mix-a${AUDIO_CHAIN_VERSION}-${soundtrackKey}.m4a`);
    await mixSoundtrack({ ...sound, voiceFile: o.narration.audio, out: mixed });
    await once(o.out, (partialOut) => segmentedFinalPass({ silent: o.silent, audio: mixed, vf, crf: q.crf, seconds: o.narration.seconds, segments, out: partialOut }));
  } else {
    const { inputs, filter, label } = await soundtrackGraph(sound);
    const audio = [...inputs, ...(filter ? ["-filter_complex", filter] : []), "-map", "0:v", "-map", label];
    await once(o.out, (partialOut) =>
      ffmpeg([
        "-i", o.silent, "-i", o.narration.audio, ...audio,
        "-vf", `${vf},format=yuv420p`,
        // Hạt phim làm bitrate phình (12 phút ≈ 256MB) → chặn ~5Mbps, đủ nét cho YouTube 1080p.
        ...finalVideoCodec(q.crf),
        "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", partialOut,
      ]),
    );
  }
  await writeFile(`${o.out}.key`, cacheKey);
  console.log(`⏱ pass cuối (grade+phụ đề+trộn âm${segments > 1 ? `, ${segments} đoạn song song` : ""}) ${secondsSince(finalPassStart)}s`);
  return o.out;
}

/**
 * Video chương nội bộ của chế độ tập: mỗi ảnh 1 đoạn tĩnh (mờ vào/ra), nối concat copy, trộn âm thanh ở bước cuối với video copy.
 * Không phụ đề, không title card, không zoompan/xfade/grade. Giữ nguyên 1080p.
 */
export async function buildStillVideo(opts: { // clean-scan-allow: hàm dựng video tĩnh có từ trước (136 dòng); review vòng 1 LIFE-VOICE-CLEAN chỉ sửa 2 dòng comment lỗi thời trong thân, tách hàm là việc riêng
  dir: string; name: string; narration: Narration; music?: string | null; prompts: ScenePrompt[]; scenes: { start: number; end: number; zoom?: boolean }[];
  w: number; h: number; imgW: number; imgH: number;
  /** Clip động (Kaggle): cảnh được chọn dùng clip thay ảnh tĩnh; lỗi/quá hạn thì giữ ảnh tĩnh. */
  i2v?: I2vRun;
  /** AI vẽ phụ (Z-Image trên Kaggle): cảnh được giao dựng SAU, khi ảnh về; thiếu ảnh thì GPT vẽ bù. */
  zimage?: ZImageRun;
  /** Ảnh mẫu nam chính: cảnh có `hero` vẽ kèm làm tham chiếu (giữ mặt/tóc/trang phục). */
  heroRef?: string | null;
  on?: {
    image?: (i: number, file: string, model?: string) => Promise<void>; shots?: (n: number) => void; shot?: () => void; log?: (text: string) => void;
    /** Clip động đã tải về (hoặc lỗi → `failure`): cho phép upload clip lên kho và đóng bước. */
    clips?: (clips: Map<number, string>, failure: string | null) => Promise<void>;
  };
}) {
  const { dir, name, narration, prompts, scenes, w, h, on, i2v, zimage } = opts;
  on?.shots?.(scenes.length);
  const out = path.join(dir, `${name}.mp4`);
  // Bản cuối đã xuất đủ dài (job trước bị huỷ ở bước sau) thì dùng lại.
  if (await duration(out).then((d) => d >= narration.seconds - 1.5, () => false)) {
    on?.log?.("Dùng lại video đã xuất ở lần chạy trước");
    return { out };
  }
  await rm(out, { force: true });
  const imgOf = (i: number) => path.join(dir, `${name}-img-${i}.jpg`);
  // Mỗi ảnh vẽ + báo một lần (cảnh chọn làm clip được vẽ trước để đẩy Kaggle sớm, vòng chính không vẽ lại).
  const drawn = new Map<number, Promise<void>>();
  const drawScene = (i: number) => {
    if (!drawn.has(i)) {
      drawn.set(i, (async () => {
        const refs = opts.heroRef && prompts[i].hero ? [opts.heroRef] : undefined;
        const model = await drawSceneSafe({ i, total: prompts.length, prompt: prompts[i].prompt, imgOf, width: opts.imgW, height: opts.imgH, refs, log: on?.log });
        await on?.image?.(i, imgOf(i), model);
      })());
    }
    return drawn.get(i)!;
  };
  // Cảnh giao Kaggle vẽ (trừ cảnh đã có ảnh từ lần chạy trước): vòng chính bỏ qua, dựng sau khi ảnh về.
  const deferred = new Set<number>();
  if (zimage) {
    for (const i of zimage.picks) if (!(await access(imgOf(i)).then(() => true, () => false))) deferred.add(i);
    if (deferred.size) zimage.begin();
  }
  if (i2v) {
    await pool(i2v.picks, 3, drawScene);
    i2v.begin(imgOf);
  }
  // Ảnh nào áp parallax và bao nhiêu giây: 2 phút đầu đủ đoạn; phần sau theo ngân sách (cảnh action trước, rồi vài giây đầu mỗi ảnh).
  const parallaxPlan = PARALLAX_ENABLED ? planParallax(scenes.map((sc, i) => ({ ...sc, action: prompts[i].action })), PARALLAX_BUDGET) : scenes.map(() => ({ seconds: 0 }));
  const sentenceEnds = narration.cues.filter((c) => /[.!?…]["”'»)]*$/.test(c.text.trim())).map((c) => c.end);
  const buildSegment = async (sc: (typeof scenes)[number], i: number) => {
    const img = imgOf(i);
    await drawScene(i);
    const file = path.join(dir, `${name}-seg-${String(i).padStart(3, "0")}.mp4`);
    const frames = stillFrames(sc.start, sc.end);
    // Cảnh đánh nhau: zoom chậm và nhẹ như cảnh zoom thường (still.ts, LIFE-VOICE-CLEAN AC-4 — hết rung/chớp). Ảnh vẫn tĩnh nhưng máy quay có nhịp.
    const subs = await segmentSubs(dir, `${name}-${i}`, narration.cues, sc.start, sc.end, w, h);
    const segment = { img, frames, w, h, logoCrop: LOGO_CROP, zoom: sc.zoom, action: prompts[i].action, subs };
    // Góc máy ảo: cảnh dài cắt thành nhiều shot ~4s (đổi khung, cắt đúng lúc hết câu), shot nào cũng đẩy máy chậm (ảnh không đứng im),
    // rồi nối copy thành 1 file đoạn.
    const shots = SHOT_CUTS && parallaxPlan[i].seconds <= 0 ? planShots(sc.start, sc.end, sentenceEnds) : [];
    if (shots.length > 1) {
      await once(file, async (tmp) => {
        const parts: string[] = [];
        for (const [k, sh] of shots.entries()) {
          const part = path.join(dir, `${name}-seg-${String(i).padStart(3, "0")}-${k}.mp4`);
          const shotSubs = await segmentSubs(dir, `${name}-${i}-${k}`, narration.cues, sh.start, sh.end, w, h);
          await once(part, (t) =>
            ffmpeg(stillSegmentArgs({ ...segment, frames: stillFrames(sh.start, sh.end), action: k === 0 && segment.action, zoom: true, subs: shotSubs, framing: sh.framing, out: t })),
          );
          parts.push(part);
        }
        const list = path.join(dir, `${name}-seg-${String(i).padStart(3, "0")}-parts.txt`);
        await writeFile(list, parts.map((p) => `file '${p}'`).join("\n"));
        await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", tmp]);
        for (const p of parts) await rm(p, { force: true });
      });
      on?.shot?.();
      return file;
    }
    await once(file, async (tmp) => {
      const workDir = parallaxWorkDir(img);
      const files = parallaxPlan[i].seconds > 0 ? await prepareParallax({ img, workDir, w, h, logoCrop: LOGO_CROP }) : null;
      try {
        if (files) {
          const parallax = { files, motion: parallaxMotionFor(i), motionFrames: Math.round(parallaxPlan[i].seconds * STILL_FPS) };
          // Lỗi ffmpeg ở đồ thị parallax cũng không làm hỏng render: dựng lại bằng zoompan/tĩnh như cũ.
          await ffmpeg(stillSegmentArgs({ ...segment, out: tmp, parallax })).catch((e) => {
            console.warn(`⚠ Parallax ảnh ${i} lỗi, dùng dựng cũ:`, e instanceof Error ? e.message.slice(0, 200) : e);
            return ffmpeg(stillSegmentArgs({ ...segment, out: tmp }));
          });
        } else await ffmpeg(stillSegmentArgs({ ...segment, out: tmp }));
      } finally {
        if (files) await cleanupParallax(workDir);
      }
    });
    on?.shot?.();
    return file;
  };
  const files = await pool(scenes, 3, (sc, i) => (deferred.has(i) ? Promise.resolve("") : buildSegment(sc, i)));
  if (zimage && deferred.size) {
    on?.log?.("Chờ ảnh vẽ phụ từ Kaggle (Z-Image)");
    const { images, failure } = await zimage.collect();
    if (failure) on?.log?.(`Z-Image: ${failure} — GPT vẽ bù phần thiếu`);
    for (const [i, file] of images) {
      if (!deferred.has(i)) continue;
      await copyFile(file, imgOf(i));
      // Đánh dấu đã vẽ để buildSegment không gọi GPT; báo ảnh cho màn flow như ảnh thường.
      drawn.set(i, on?.image?.(i, imgOf(i), ZIMAGE_MODEL) ?? Promise.resolve());
    }
    await pool([...deferred], 3, async (i) => {
      files[i] = await buildSegment(scenes[i], i);
    });
  }
  let sfx: string | null = null;
  if (i2v) {
    // Kaggle chạy song song với dựng các đoạn tĩnh ở trên; giờ chờ nốt (có hạn) rồi thay đoạn của cảnh có clip.
    on?.log?.("Chờ clip động từ Kaggle");
    const { clips, failure } = await i2v.collect();
    await pool([...clips.entries()], 2, async ([scene, clip]) => {
      const seg = path.join(dir, `${name}-seg-clip-${String(scene).padStart(3, "0")}.mp4`);
      const sc = scenes[scene];
      const subs = await segmentSubs(dir, `${name}-clip-${scene}`, narration.cues, sc.start, sc.end, w, h);
      await buildClipSegment({ clip, img: imgOf(scene), file: seg, start: sc.start, end: sc.end, w, h, logoCrop: LOGO_CROP, subs });
      files[scene] = seg;
    });
    await on?.clips?.(clips, failure);
  }
  // Tiếng hiệu ứng: cú "ầm" vào đúng lúc mở cảnh đánh nhau + hiệu ứng của clip động.
  // Chạy cả khi KHÔNG có clip động — cảnh hành động lúc nào cũng có. Lỗi thì bỏ, tập vẫn có giọng + nhạc như cũ.
  const events = [
    ...sfxImpactEvents(scenes.map((sc, i) => ({ ...sc, action: prompts[i].action })), narration.seconds),
    ...(i2v ? sfxEvents(i2v.clips, scenes, narration.seconds) : []),
  ].sort((a, b) => a.at - b.at);
  if (events.length) {
    const file = path.join(dir, `${name}-sfx.wav`);
    try {
      await once(file, (tmp) => ffmpeg(sfxTrackArgs(events, narration.seconds, tmp)));
      sfx = file;
      on?.log?.(`Tiếng hiệu ứng: ${events.length} tiếng`);
    } catch (e) {
      on?.log?.(`⚠ Không dựng được tiếng hiệu ứng: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
    }
  }
  on?.log?.(`Nối đoạn + trộn giọng, nhạc nền${sfx ? ", tiếng hiệu ứng" : ""} (video copy)`);
  const list = path.join(dir, `${name}-segments.txt`);
  await writeFile(list, files.map((f) => `file '${f}'`).join("\n"));
  const music = opts.music ?? (await ambientBed(dir));
  const voiceGain = voiceGainDb(await measureLufs(narration.audio));
  await once(out, (tmp) =>
    ffmpeg(episodeMuxArgs({ list, narration: narration.audio, music, seconds: narration.seconds, isAmbient: music.endsWith("ambient.wav"), voiceGain, sfx, out: tmp })),
  );
  return { out };
}

/** Chữ hook 2 giây đầu Short: xuống 2 dòng khi dài, cỡ chữ co theo dòng dài nhất để không tràn mép. */
function hookText(hook: string, w: number) {
  const words = hook.toUpperCase().split(/\s+/).filter(Boolean);
  let lines = [words.join(" ")];
  if (lines[0].length > 11 && words.length > 1) {
    // Chia 2 dòng cân nhau theo số ký tự.
    let best = 1;
    for (let i = 1; i < words.length; i++) {
      const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
      if (diff < Math.abs(words.slice(0, best).join(" ").length - words.slice(best).join(" ").length)) best = i;
    }
    lines = [words.slice(0, best).join(" "), words.slice(best).join(" ")];
  }
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.round(Math.min(w / 8.5, (w * 0.86) / (longest * 0.66)));
  // Mỗi dòng một drawtext để canh giữa từng dòng (text_align không có trên FFmpeg cũ của máy render).
  const lineH = Math.round(size * 1.15);
  const top = `h*0.3-${Math.round((lineH * lines.length) / 2)}`;
  return lines
    .map(
      (line, i) =>
        `,drawtext=fontfile=${filterPath(FONT)}:text='${escText(line)}':fontsize=${size}:fontcolor=#FFD23F:borderw=${Math.round(size / 11)}:bordercolor=black:x=(w-tw)/2:y=${top}+${i * lineH}:alpha='if(lt(t,0.25),t/0.25,if(lt(t,1.9),1,max(0,(2.3-t)/0.4)))':enable='lt(t,2.3)'`,
    )
    .join("");
}

/**
 * Nhạc nền trong pipeline/music/ (Kevin MacLeod, incompetech.com — CC BY 4.0: được kiếm tiền, phải ghi công).
 * Chọn theo id video để chạy lại vẫn đúng bài đã ghi công trong mô tả.
 */
export async function pickMusic(seed: number) {
  const dir = path.resolve("pipeline/music");
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".mp3")).sort();
  return files.length ? path.join(dir, files[seed % files.length]) : null;
}

/** Nhạc cảm xúc kênh chuyện đời (piano/strings buồn, Kevin MacLeod CC BY 4.0) — chủ kênh muốn có nhạc từ 20/11/2026. */
export async function lifeMusicTracks() {
  const dir = path.resolve("pipeline/music/life");
  return (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".mp3")).sort().map((f) => path.join(dir, f));
}

/** Ghi công gộp cho mọi bài trong nền nhạc chuyện đời (CC BY bắt buộc ghi công từng bài). */
export function lifeMusicCredit(allTracks: string[]) {
  const tracks = allTracks.filter((track) => !isAiMusicFile(track));
  if (!tracks.length) return "";
  const titles = tracks.map((t) => `"${path.basename(t, ".mp3")}"`).join(", ");
  return `Nhạc nền: ${titles} – Kevin MacLeod (incompetech.com)\nLicensed under Creative Commons: By Attribution 4.0 License\nhttp://creativecommons.org/licenses/by/4.0/`;
}

/** Xáo thứ tự theo seed (cùng video → cùng thứ tự; video khác → mở bằng bài khác). */
export function seededOrder<T>(items: T[], seed: number): T[] {
  const a = [...items];
  let x = (seed * 2654435761) >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    const j = x % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Nền nhạc dài đủ `seconds`: nối các bài theo thứ tự xáo, mỗi bài fade vào/ra 4 giây (hết danh sách thì lặp lại).
 * Một bài lặp suốt 90 phút nghe đơn điệu — 11 bài (~46 phút) mỗi bài nghe tối đa 2 lần.
 */
export async function lifeMusicBed(dir: string, seconds: number, seed: number) {
  const tracks = seededOrder(await lifeMusicTracks(), seed);
  if (!tracks.length) return null;
  const out = path.join(dir, "life-music.m4a");
  if (await duration(out).then((d) => d >= seconds - 1, () => false)) return out;
  const list: { file: string; len: number }[] = [];
  let total = 0;
  for (let k = 0; total < seconds + 5; k++) {
    const file = tracks[k % tracks.length];
    const len = await duration(file);
    list.push({ file, len });
    total += len;
  }
  const FADE_S = 4;
  const inputs = list.flatMap((t) => ["-i", t.file]);
  const chains = list.map((t, i) => `[${i}:a]afade=t=in:d=${FADE_S},afade=t=out:st=${Math.max(0, t.len - FADE_S).toFixed(2)}:d=${FADE_S},aformat=sample_rates=44100:channel_layouts=mono[t${i}]`);
  const concat = `${list.map((_, i) => `[t${i}]`).join("")}concat=n=${list.length}:v=0:a=1,atrim=0:${seconds.toFixed(2)}[out]`;
  await once(out, (tmp) => ffmpeg([...inputs, "-filter_complex", `${chains.join(";")};${concat}`, "-map", "[out]", "-c:a", "aac", "-b:a", "96k", tmp]));
  return out;
}

/**
 * Đoạn mở đầu kiểu Short cho video dài chuyện đời: kịch bản Short (câu đầu là biến cố đau nhất, dừng ngay trước sự thật)
 * bỏ câu cuối mời "nghe trọn câu chuyện trên kênh" (đang ở trong video rồi). Short #66 được 3.512 view, video dài 125 (20/11/2026).
 */
export function coldOpenText(shortScript: string) {
  const parts = sentences(stripTags(shortScript));
  while (parts.length > 2 && /kênh|video|nghe trọn|nghe hết|đăng ký|theo dõi|bấm|link|full/i.test(parts[parts.length - 1])) parts.pop();
  return parts.join(" ");
}

/** Nối các mp4 h264+aac không mã hoá lại qua mpegts; true khi file ra đủ thời lượng và giải mã sạch lỗi. */
async function joinViaTransportStream(files: string[], out: string): Promise<boolean> {
  const parts = files.map((_, i) => `${out}.${i}.ts`);
  try {
    await Promise.all(files.map((f, i) => ffmpeg(["-i", f, "-c", "copy", "-bsf:v", "h264_mp4toannexb", "-f", "mpegts", parts[i]])));
    const bridged = `${out}.bridge.mp4`;
    await rm(bridged, { force: true });
    await ffmpeg(["-i", `concat:${parts.join("|")}`, "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "+faststart", "-f", "mp4", bridged]);
    const expected = (await Promise.all(files.map((f) => duration(f)))).reduce((n, d) => n + d, 0);
    // Cảnh báo dts của bộ mux khi nối x264 (B-frame) với NVENC là vô hại; lỗi giải mã thật mới loại.
    const decodeErrors = (await ffmpegLog(["-v", "error", "-i", bridged, "-f", "null", "-"])).split("\n").filter((l) => l.trim() && !/non monotonically increasing dts/.test(l));
    const clean = decodeErrors.length === 0;
    if (!clean || Math.abs((await duration(bridged)) - expected) > 1) {
      await rm(bridged, { force: true });
      return false;
    }
    await rename(bridged, out);
    return true;
  } finally {
    await Promise.all(parts.map((p) => rm(p, { force: true })));
  }
}

/** Nối mở đầu + thân video. Cùng thông số mã hoá (cùng buildVideo) thì nối thẳng không mã hoá lại; khác thì mã hoá lại. */
export async function joinVideos(files: string[], out: string) {
  const probe = async (f: string) => (await ffmpegLog(["-i", f, "-f", "null", "-t", "0", "-"]).catch(() => "")).match(/Stream #0:\d.*?(Video|Audio): [^\n]*/g)?.map((l) => l.replace(/\(default\)|\[.*?\]|\d+ kb\/s|0x[0-9a-f]+/g, "").trim()).join("|") ?? "";
  const [a, b] = await Promise.all(files.map(probe));
  const list = `${out}.txt`;
  await writeFile(list, files.map((f) => `file '${f}'`).join("\n"));
  if (a && a === b) return once(out, (tmp) => ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", tmp]));
  // Khác bộ mã hoá (vd thân dựng bằng NVENC trên Kaggle, mở đầu bằng libx264): nối thẳng bằng concat sẽ dùng SPS/PPS của file đầu cho cả hai → hỏng hình.
  // Cầu mpegts (tham số nằm trong luồng, mỗi file kèm bộ riêng) nối không mã hoá lại; kiểm giải mã được thì dùng, không thì mã hoá lại.
  if (await joinViaTransportStream(files, out).catch(() => false)) return;
  console.warn("  ⚠ Mở đầu và thân khác thông số — nối có mã hoá lại");
  return once(out, (tmp) => ffmpeg([...files.flatMap((f) => ["-i", f]), "-filter_complex", `${files.map((_, i) => `[${i}:v]setsar=1[s${i}];[s${i}][${i}:a]`).join("")}concat=n=${files.length}:v=1:a=1[v][a]`, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", tmp]));
}

/**
 * Dòng ghi công trong mô tả. File `<tên bài>.txt` cạnh bài nhạc thì dùng nội dung đó (rỗng = nhạc không cần ghi công,
 * vd YouTube Audio Library loại không yêu cầu); không có thì là bài Kevin MacLeod — ghi công bắt buộc của CC BY 4.0.
 */
export function musicCredit(file: string) {
  if (isAiMusicFile(file)) return "";
  const sidecar = file.replace(/\.mp3$/, ".txt");
  if (existsSync(sidecar)) return readFileSync(sidecar, "utf8").trim();
  const title = path.basename(file, ".mp3");
  return `Nhạc nền: "${title}" – Kevin MacLeod (incompetech.com)\nLicensed under Creative Commons: By Attribution 4.0 License\nhttp://creativecommons.org/licenses/by/4.0/`;
}

/**
 * Nền âm thanh "ma đạo" tự sinh khi chưa có nhạc: tiếng trầm 55/82Hz lên xuống chậm + gió (brown noise lọc thấp) + vang.
 * Sinh bằng FFmpeg nên không dính bản quyền; dài 3 phút, lặp khi video dài hơn.
 */
async function ambientBed(dir: string) {
  const out = path.join(dir, "ambient.wav");
  if (await access(out).then(() => true, () => false)) return out;
  const drone =
    "aevalsrc='0.22*sin(2*PI*55*t)*(0.65+0.35*sin(2*PI*0.045*t))+0.14*sin(2*PI*82.41*t)*(0.6+0.4*sin(2*PI*0.031*t+1.3))+0.06*sin(2*PI*110*t)*(0.5+0.5*sin(2*PI*0.07*t+2))':s=44100:d=180";
  await ffmpeg([
    "-f", "lavfi", "-i", drone,
    "-f", "lavfi", "-i", "anoisesrc=color=brown:amplitude=0.35:d=180:r=44100",
    "-filter_complex",
    "[1:a]lowpass=f=320,volume=0.55[w];[0:a][w]amix=inputs=2:normalize=0,aecho=0.8:0.6:160|320:0.35|0.2,afade=t=in:d=4,afade=t=out:st=176:d=4,aformat=channel_layouts=stereo",
    out,
  ]);
  return out;
}

/** Hàm băm dùng cho khoá cache theo nội dung của lượt dựng. */
const RENDER_DIGEST_ALGORITHM = "sha256";
/** Dạng mã hoá phù hợp để dùng digest trong tên tệp. */
const RENDER_DIGEST_ENCODING = "hex";

/**
 * Tuỳ chọn một phương án thumbnail: tên file, seed, ảnh tham chiếu, bố cục chữ, bảng màu chữ, và `src` = ảnh nền có sẵn
 * (vd ảnh cảnh đầu) — dựng thẳng bằng ffmpeg, KHÔNG gọi AI vẽ (dự phòng khi hết lượt vẽ).
 */
export type ThumbnailVariant = {
  /** Tên tệp đầu ra chưa kèm phần mở rộng. */
  name?: string;
  /** Seed của bố cục. */
  seed?: number;
  /** Ảnh mẫu nhân vật. */
  refs?: string[];
  /** Vị trí chữ kiểu chữ nổ. */
  layout?: BlastLayout;
  /** Ảnh nền có sẵn. */
  src?: string;
  /** Màu chữ nổ. */
  palette?: BlastPalette;
  /** Dòng chữ từ tiêu đề truyện đời. */
  lifeCaption?: readonly string[];
  /** Tên hiển thị của kênh đăng ảnh. */
  channelName?: string;
};

/**
 * File ảnh nền thumbnail: truyện đời gắn mã băm prompt để đổi prompt thì vẽ lại.
 * @param dir - thư mục render
 * @param name - tên thumbnail (không đuôi)
 * @param prompt - prompt ảnh nền
 * @param isLifeCaption - thumbnail truyện đời có chữ
 * @returns đường dẫn ảnh nền
 */
function thumbnailSourceFile(dir: string, name: string, prompt: string, isLifeCaption: boolean): string {
  const backgroundKey = isLifeCaption ? `-${createHash(RENDER_DIGEST_ALGORITHM).update(prompt).digest(RENDER_DIGEST_ENCODING)}` : "";

  return path.join(dir, `${name}${backgroundKey}-src.jpg`);
}

/**
 * Thumbnail kiểu "chữ nổ" (thumb-blast.ts): mặt nhân vật nửa trái, 2–3 từ cực to nửa phải; không nhãn/số tập
 * (bản chủ kênh làm tay không nhãn được vidIQ chấm 98). Trả đường dẫn file jpg 1280×720.
 */
export async function thumbnail(dir: string, prompt: string, text: string, variant: ThumbnailVariant = {}) {
  const name = variant.name ?? "thumbnail";
  const img = variant.src ?? thumbnailSourceFile(dir, name, prompt, Boolean(variant.lifeCaption));
  if (!variant.src) {
    const artBrief = variant.lifeCaption ? prompt : `${prompt}, YouTube thumbnail, 16:9`;
    const seed = variant.seed ?? DEFAULT_THUMB_SEED;
    await drawImage(artBrief, img, { width: THUMBNAIL_WIDTH, height: THUMBNAIL_HEIGHT, seed, refs: variant.refs });
  }
  const out = path.join(dir, `${name}.jpg`);
  const colorGrade = variant.lifeCaption ? LIFE_THUMB_DAYLIGHT_GRADE : DEFAULT_THUMB_GRADE;
  const grade = `${LOGO_CROP}scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720:(iw-ow)/2:(ih-oh)*0.3,${colorGrade},unsharp=5:5:0.8`;
  if (variant.lifeCaption) {
    const overlay = path.join(dir, `${name}-lettering-${randomUUID()}.png`);
    try {
      await writeFile(overlay, await renderLifeThumbnailLettering(variant.lifeCaption, variant.channelName));
      await ffmpeg(["-i", img, "-i", overlay, "-filter_complex", `[0:v]${grade}[bg];[bg][1:v]overlay`, "-frames:v", "1", "-q:v", "2", out]);
    } finally {
      await rm(overlay, { force: true });
    }
    return out;
  }
  const draw = BURN_TEXT ? blastFilter(text, variant.layout, undefined, variant.palette) : "";
  await ffmpeg(["-i", img, "-vf", `${grade}${draw}`, "-q:v", "2", out]);
  return out;
}

/** Seed dùng khi caller không chỉ định bố cục riêng. */
const DEFAULT_THUMB_SEED = 42;
/** Chiều rộng ảnh nền thumbnail. */
const THUMBNAIL_WIDTH = 1280;
/** Chiều cao ảnh nền thumbnail. */
const THUMBNAIL_HEIGHT = 720;
/** Seed gốc cho bộ ba ảnh truyện đời. */
const LIFE_THUMB_SEED = 55;
/** Tăng sáng trung gian và giữ sắc da khi ảnh đã có ánh sáng ban ngày. */
const LIFE_THUMB_DAYLIGHT_GRADE = "eq=contrast=1.02:brightness=0.045:gamma=1.12:saturation=1.24";
/** Tông ảnh mặc định cho các kênh đang dùng chữ nổ. */
const DEFAULT_THUMB_GRADE = "eq=contrast=1.12:saturation=1.25";

/** Thông tin để dựng cùng bộ ba ảnh tại pipeline xuất bản và bản xem thử cục bộ. */
export type LifeThumbnailsInput = {
  /** Hồ sơ nhân vật chính lớn tuổi hiện trong thumbnail (không phải người dẫn chuyện). */
  narrator?: Script["narrator"];
  /** Tên kênh từ kết nối YouTube của series. */
  channelName?: string;
  dir: string;
  /** Chữ đã viết và nhân vật xuất hiện trong câu chuyện. */
  m: Pick<Awaited<ReturnType<typeof videoMeta>>, "thumbnailText" | "thumbnailPrompt" | "characterLook"> & { thumbnailCast?: string; thumbnailPromptConfront?: string; thumbnailPromptReversal?: string; thumbnailTextConfront?: string; thumbnailTextReversal?: string; lifePublicationAudit?: VideoMeta["lifePublicationAudit"]; passedCaptionFields?: string[] };
  number: number;
  title: string;
  log: (t: string) => void;
  /** Quy tắc ảnh của cùng bản học đã dùng khi sinh tiêu đề. */
  thumbnailRules?: string;
  /** Ảnh có sẵn để so sánh các bộ chữ trên cùng nền. */
  backgrounds?: Partial<Record<ThumbId, string>>;
};

/** Kế hoạch vẽ một phương án thumbnail truyện đời. */
type LifeThumbnailPlan = {
  /** Phương án A/B/C. */
  id: ThumbId;
  /** Tên file thumbnail (không đuôi). */
  name: string;
  /** Prompt ảnh nền. */
  imagePrompt: string;
  /** Chữ in lên thumbnail, từng dòng. */
  caption: string[];
  /** Seed vẽ. */
  seed: number;
  /** Ảnh nền có sẵn; có thì không vẽ. */
  background?: string;
};

/**
 * @param copy - Kết quả kiểm định metadata.
 * @param field - Trường chữ ảnh.
 * @returns Câu này đã đạt kiểm định nên in nguyên.
 */
function isCaptionAudited(copy: Pick<LifeThumbnailsInput["m"], "lifePublicationAudit" | "passedCaptionFields">, field: LifePublicationField): boolean {
  return Boolean(copy.lifePublicationAudit) || Boolean(copy.passedCaptionFields?.includes(field));
}

/**
 * Lập kế hoạch ba phương án thumbnail từ tiêu đề cuối và bản học của kênh; phương án lập lỗi bị ghi log và bỏ.
 * @param thumbnailInput - dữ liệu dựng thumbnail
 * @returns kế hoạch từng phương án
 */
async function planLifeThumbnails(thumbnailInput: LifeThumbnailsInput): Promise<LifeThumbnailPlan[]> {
  const o = thumbnailInput;
  const rules = o.thumbnailRules ?? (await getLifeMetaPlaybook()).thumbnailRules;
  const suggestedTexts: Record<ThumbId, string> = {
    a: o.m.thumbnailTextConfront || o.m.thumbnailText,
    b: o.m.thumbnailText,
    c: o.m.thumbnailTextReversal || o.m.thumbnailText,
  };
  const captionFields: Record<ThumbId, LifePublicationField> = {
    a: o.m.thumbnailTextConfront ? LifePublicationField.ThumbnailTextConfront : LifePublicationField.ThumbnailText,
    b: LifePublicationField.ThumbnailText,
    c: o.m.thumbnailTextReversal ? LifePublicationField.ThumbnailTextReversal : LifePublicationField.ThumbnailText,
  };
  const plans: LifeThumbnailPlan[] = [];
  const cast = o.m.thumbnailCast ?? o.m.characterLook;
  const scenes = lifeThumbPrompts(o.m);
  const styles = lifeThumbStyle();
  const storySeed = LIFE_THUMB_SEED + o.number;
  for (const [index, id] of THUMB_IDS.entries()) {
    try {
      const caption = lifeThumbnailCaption({ title: o.title, suggestedText: suggestedTexts[id], publicationAudited: isCaptionAudited(o.m, captionFields[id]), elderAudience: Boolean(o.narrator) });
      const imagePrompt = lifeThumbnailPhotoBrief({ id, title: o.title, cast, scene: scenes[id], rules, narrator: o.narrator, style: styles[id] });
      const name = thumbFile(id).replace(/\.jpg$/, "");
      const seed = thumbSeed(storySeed, index);
      const background = o.backgrounds?.[id];
      plans.push({ id, name, imagePrompt, caption, seed, background });
    } catch (e) {
      o.log(`Thumbnail ${id.toUpperCase()} lỗi: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return plans;
}

/**
 * Ảnh nền ba thumbnail truyện đời còn phải vẽ (phương án đã có ảnh nền sẵn thì bỏ) — cùng nguồn tên file với `lifeThumbnails`.
 * @param thumbnailInput - dữ liệu dựng thumbnail
 * @returns yêu cầu vẽ ảnh nền 1280×720
 */
async function lifeThumbnailRequests(thumbnailInput: LifeThumbnailsInput): Promise<WebImageRequest[]> {
  const plans = await planLifeThumbnails(thumbnailInput);
  const drawable = plans.filter((plan) => !plan.background);

  return drawable.map((plan) => ({
    file: thumbnailSourceFile(thumbnailInput.dir, plan.name, plan.imagePrompt, true),
    prompt: plan.imagePrompt,
    width: THUMBNAIL_WIDTH,
    height: THUMBNAIL_HEIGHT,
  }));
}

/**
 * Vẽ ba phương án từ tiêu đề cuối và bản học của kênh. Ảnh nền chờ extension vẽ thì gom đủ ba rồi ném một sentinel.
 * @param o - dữ liệu dựng thumbnail
 * @returns file từng phương án để caller chọn, lưu hoặc so sánh
 */
export async function lifeThumbnails(o: LifeThumbnailsInput): Promise<{ id: ThumbId; file: string; caption: string }[]> {
  const plans = await planLifeThumbnails(o);
  const out: { id: ThumbId; file: string; caption: string }[] = [];
  const pendingRequests: WebImageRequest[] = [];
  for (const plan of plans) {
    try {
      const lettering = plan.caption.join(" ");
      const file = await thumbnail(o.dir, plan.imagePrompt, lettering, { name: plan.name, seed: plan.seed, lifeCaption: plan.caption, channelName: o.channelName, src: plan.background });
      out.push({ id: plan.id, file, caption: lettering });
    } catch (e) {
      if (e instanceof WebArtistPendingError) {
        pendingRequests.push(...e.requests);
        continue;
      }

      if (e instanceof QuotaExhaustedError) {
        throw e;
      }

      o.log(`Thumbnail ${plan.id.toUpperCase()} lỗi: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (pendingRequests.length > 0) {
    throw new WebArtistPendingError(pendingRequests);
  }

  const renderedIds = out.map(thumb => thumb.id);
  const completedIds = new Set(renderedIds);
  const completeSet = THUMB_IDS.every(id => completedIds.has(id));
  if (!completeSet) {
    throw new Error("Chưa vẽ đủ ba thumbnail A/B/C; chạy lại để dựng tiếp các ảnh thiếu.");
  }

  return out;
}

/** Giọng đọc nén nhẹ (mono 64k) để nghe thử trên màn flow — file WAV gốc quá nặng. */
async function previewAudio(wav: string, out: string) {
  await ffmpeg(["-i", wav, "-ac", "1", "-c:a", "aac", "-b:a", "64k", out]);
  return out;
}

/** Upload phụ (ảnh cảnh, giọng nghe thử): lỗi chỉ cảnh báo, không làm hỏng render. */
async function uploadPreview(videoId: number, releaseId: number | null, file: string, name?: string) {
  try {
    return await uploadAsset(videoId, releaseId, file, name);
  } catch (error) {
    const detail = error instanceof Error ? error.message : error;
    console.warn("⚠ Upload xem trước lỗi:", detail);

    return null;
  }
}

/** Local render có ảnh cảnh dù không cấu hình Release. Chỉ lỗi upload thực mới bỏ sceneFile. */
type ScenePreview = {
  /** Video sở hữu cảnh. */
  videoId: number;
  /** Release có thể vắng khi dựng local. */
  releaseId: number | null;
  /** Tệp ảnh đã dựng. */
  file: string;
  /** Bản phim được theo dõi. */
  which: Parameters<Tracker["sceneFile"]>[0];
  /** Vị trí cảnh trong bản phim. */
  index: number;
  /** Tiến độ của lượt dựng hiện tại. */
  track: Pick<Tracker, "sceneFile">;
};

/** Ghi nhận ảnh khi upload thành công hoặc khi dựng local. */
export async function uploadScenePreview(input: ScenePreview) {
  const { videoId, releaseId, file, which, index, track } = input;
  const uploadedAssetId = await uploadPreview(videoId, releaseId, file);
  if (uploadedAssetId !== null) track.sceneFile(which, index, path.basename(file));
}

/** Prompt đã gửi AI, cắt gọn để lưu vào tiến độ. */
function clip(req: { system: string; prompt: string }) {
  return `[system] ${req.system}\n\n${req.prompt}`.slice(0, 4000);
}

/** Cache cảnh/ảnh của video chương gắn với số ảnh `n`: đổi cách chia (vd chuyển sang chế độ tập) thì bỏ ảnh/cảnh cũ — ảnh lệch lời đọc. */
async function resetStaleScenes(dir: string, plan: string) {
  const marker = path.join(dir, "scene-plan.txt");
  if ((await readFile(marker, "utf8").catch(() => "")) === plan) return;
  for (const f of await readdir(dir).catch(() => [] as string[])) if (/^long-(img-\d+\.jpg|shot|group|silent|seg|clip|i2v)/.test(f)) await rm(path.join(dir, f), { force: true });
  await writeFile(marker, plan);
}

/**
 * Preserve approval evidence when the renderer replaces publication metadata.
 * @param meta - Metadata read before the render attempt.
 * @returns Existing evidence without extending it to a new revision.
 */
function approvedRewriteMarker(meta: VideoMeta | null) {
  const heldEdit = { heldRevision: meta?.heldRevision, editorialApproval: meta?.editorialApproval };
  if (meta?.elderRewriteState === LifeElderRewriteState.Approved) {
    return { ...heldEdit, elderRewriteState: LifeElderRewriteState.Approved, elderReviewCopy: meta.elderReviewCopy };
  }

  return heldEdit;
}

/** Văn bản và giọng đọc nguyên liệu tập dựa trên nguồn của chương. */
async function internalChapterSpeech({ chapter: c, series: s }: InternalChapterInput) {
  const life = isLifeStory(s);
  const engine = life && narratorEngines({ life, history: false, voice: LIFE_NARRATOR_VOICE, narrators: await loadNarrators(s.id) })[0];
  if (life && !engine) {
    throw new VoiceUnavailableError("Không có giọng đọc cho người dẫn chuyện của chương.");
  }

  const voice = engine ? `${engine.prefix}${engine.narrator}` : s.ttsVoice;
  const tempo = life ? LIFE_NARRATION_TEMPO : NARRATION_TEMPO;
  const longText = life ? chapterNarration(c.content) : c.content;

  return { voice, tempo, text: longText };
}

/** Chương và bộ đang dựng nguyên liệu cho một tập ghép. */
interface InternalChapterInput {
  /** Bản ghi nguồn của giọng và văn bản. */
  chapter: Chapter;
  /** Preset giọng cũ cho chương chưa có hồ sơ. */
  series: Series;
}

/**
 * Video chương của chế độ tập: chỉ là nguyên liệu để ghép tập (không đăng lẻ, không Short, không thumbnail, không SEO/vidIQ,
 * không playlist, không upload xem trước). Giọng + ảnh (1 ảnh/60 giây) + video ảnh tĩnh (buildStillVideo); xong thì `ready`, chờ ghép.
 */
async function renderInternalChapter(o: { videoId: number; s: Series; c: Chapter; dir: string; track: Tracker; releaseId: number | null; priorMeta: VideoMeta | null }) {
  const { videoId, s, c, dir, track, releaseId } = o;
  track.start("agent", { long: 1 });
  // Ngoại hình + ảnh mẫu nam chính CỐ ĐỊNH cả bộ (hero.ts) — hết cảnh nào mặt nấy.
  const hero = await heroRef(s, dir);
  const look = { characterLook: hero.look };
  track.model("agent", textProvider().lastModel);
  const music = await pickMusic(videoId);
  const credit = music ? `\n\n${musicCredit(music)}` : "";
  const meta: VideoMeta = {
    ...approvedRewriteMarker(o.priorMeta),
    title: `Chương ${c.number}: ${c.title}`,
    description: `Nguyên liệu của tập — không đăng lẻ.${credit}`,
    tags: [], shortTitle: "", shortDescription: "",
  };
  await db().update(videos).set({ meta: carryTrueLifeMeta({ meta, priorMeta: o.priorMeta }) }).where(eq(videos.id, videoId));

  // Không đọc "Tên truyện. Chương N: …" ở đầu: người xem từ đề xuất thoát ngay ở câu đọc máy đó. Tập tự mở bằng đoạn cao trào + câu chuyển.
  const { voice, tempo, text: longText } = await internalChapterSpeech({ chapter: c, series: s });
  track.start(NARRATION_PROGRESS_STEP, { long: ttsChunks(longText).length });
  track.log(NARRATION_PROGRESS_STEP, `Giọng ${voice}`);
  console.log("● Chương nội bộ: đọc giọng");
  const long = await narrate(longText, dir, voice, (i, total) => track.tick(NARRATION_PROGRESS_STEP, LONG_VIDEO_PROGRESS, `Đoạn ${i + 1}/${total}`), LONG_CUE_CHARS, tempo);

  track.finish(NARRATION_PROGRESS_STEP);

  // 2 phút đầu ~6 giây/ảnh (zoom nhẹ), phần sau 1 ảnh/30 giây; lời cảnh lấy theo cue đang đọc trong khoảng của ảnh.
  // Chương mở đầu tập: nhịp nhanh + dày clip tới phút 15 (vùng giữ chân của cả tập).
  const opener = s.episodeChapters > 0 && (await episodeOpener(s.id, c.number, s.episodeChapters).catch(() => false));
  if (opener) console.log("  Chương mở đầu tập — 15 phút đầu nhịp nhanh, nhiều clip động");
  // Đổi ảnh đúng lúc HẾT CÂU (không cắt giữa câu) — hình mới đi cùng câu mới.
  const spans = snapToSentences(planChapterScenes(long.seconds, opener), long.cues);
  const n = spans.length;
  const planTag = `fast-${n}`;
  await resetStaleScenes(dir, planTag);
  const scenes = spans.map((sp) => ({ ...sp, text: cueTextBetween(long.cues, sp.start, sp.end) }));
  const prompts = await cached(path.join(dir, `long-scenes-${planTag}.json`), () => scenePrompts(look.characterLook, scenes.map((x) => x.text)));
  track.tick("agent", "long", `${n} prompt cảnh`);
  track.finish("agent");

  track.set({ prompts: { scenes: clip(scenesRequest(look.characterLook, scenes.map((x) => x.text))) } });
  track.start("images", { long: n });
  track.start("video");
  // Như video thường: ghi AI vẽ đã dùng + gửi từng ảnh lên kho để màn flow có "Ảnh từng cảnh" xem trước.
  const imageModels = new Set<string>();
  // Chương mở tập: đầu video động LIỀN MẠCH như phim (cảnh nối 2–3 đoạn clip), các chương sau rải clip như cũ.
  const i2v = newI2vRun({ videoId, dir, track, scenes, prompts, logoCrop: LOGO_CROP, limits: opener ? OPENER_CLIPS : undefined, continuous: opener ? OPENER_SEGMENT_BUDGET : undefined });
  if (i2v) track.start("i2v", { long: i2v.picks.length });
  const zimage = newZImageRun({ videoId, dir, scenes, prompts: prompts.map((p) => p.prompt), exclude: i2v?.picks ?? [], log: (t) => track.log("images", t) });
  const video = await buildStillVideo({
    dir, name: "long", narration: long, prompts, scenes, music, i2v, zimage, heroRef: hero.file,
    w: 1920, h: 1080, imgW: 1280, imgH: 768,
    on: {
      clips: async (clips, failure) => {
        for (const [scene, file] of clips) await uploadPreview(videoId, releaseId, file, i2v!.assetName(scene));
        if (failure && !clips.size) return void track.finish("i2v", "error", failure);
        if (failure) track.warn("i2v", failure);
        track.finish("i2v");
      },
      image: async (i, file, model) => {
        if (model && !imageModels.has(model)) {
          imageModels.add(model);
          track.model("images", [...imageModels].map((m) => m.replace(/^@cf\/[^/]+\/|^black-forest-labs\//, "")).join(" + "));
        }
        const which = "long" as const;
        await uploadScenePreview({ videoId, releaseId, file, which, index: i, track });
        track.tick("images", "long", `Ảnh ${i + 1}/${n} xong`);
      },
      shots: (count) => track.total("video", "long", count),
      shot: () => track.tick("video", "long"),
      log: (text) => track.log("video", text),
    },
  });
  track.finish("images");
  track.log("video", "Upload file lên kho");
  await uploadAsset(videoId, releaseId, video.out);
  track.finish("video");
  await track.flush();
  const completedChapter = {
    status: "ready", // clean-scan-allow: giá trị enum Postgres video_status của chương đã dựng.
    uploadStatus: "none", // clean-scan-allow: chương dùng để ghép tập không có lượt tải YouTube.
    meta,
    radioClipIds: [],
    durationSec: Math.round(long.seconds),
    publishAt: null,
    updatedAt: new Date(),
  } satisfies Partial<typeof videos.$inferInsert>;
  await db().update(videos).set(completedChapter).where(eq(videos.id, videoId));
  if (process.env.GITHUB_ACTIONS) await rm(dir, { recursive: true, force: true });
  console.log(`✔ Xong chương nội bộ #${videoId} (${Math.round(long.seconds / 60)} phút, ${n} ảnh)`);
}

/**
 * Trạng thái video sau khi dựng xong. Video ĐÃ đăng YouTube (`onYoutube`) giữ NGUYÊN `published` dù QC vòng sửa
 * (spec §8.3) ra quyết định khác `publish` — bản dựng lại ở đây chỉ để cập nhật file tải về/xem lại, KHÔNG phải
 * bản sắp đăng, nên QC trượt không được đánh lại một video đang chạy thật trên YouTube (review Task 11b round
 * 1 minor). Chưa đăng: `qcDecisionStatus` (`ready`/`awaiting_approval`/`held`, §8.4, dùng chung 2 kênh).
 */
export function finalVideoStatus(decision: QcDecision, onYoutube: boolean): (typeof videos.$inferSelect)["status"] {
  if (onYoutube) return "published";
  return qcDecisionStatus(decision);
}

/** Đầu vào `shouldAutoPublish` — gộp 3 điều kiện cổng tự đăng thành input object (thay 3 tham số rời). */
export type AutoPublishGateInput = { onYoutube: boolean; decision: QcDecision; eligible: boolean };

/** Vòng sửa QC (spec §8.3) chỉ cho tự đăng khi quyết định là `publish` — video ĐÃ lên YouTube thì không tự
 * đăng lại (tránh đăng trùng), tách riêng để test không cần dựng cả `renderVideo`. */
export function shouldAutoPublish(o: AutoPublishGateInput): boolean {
  if (o.onYoutube) return false;
  if (o.decision !== "publish") return false;
  return o.eligible;
}

/** Việc làm tiếp sau khi lượt chuyện đời dừng: video nào, có bỏ cuộc không, và thông tin để nhắc Telegram. */
type LifePassFollowUp = { videoId: number; giveUp: boolean; chapterNumber: number; runUrl: string | null };

/** Sau khi video đã về `queued`/`failed`: bỏ cuộc thì nhắc Telegram, còn lại đẩy ngay job riêng cho lượt kế (không chờ daily). */
async function afterLifePass(pass: LifePassFollowUp) {
  if (pass.giveUp) {
    await notify(`❌ <b>Render bỏ cuộc</b> video #${pass.videoId} — chương ${pass.chapterNumber}: ${MAX_RENDER_ATTEMPTS} lượt liên tiếp không dựng thêm được cảnh nào.
${pass.runUrl ?? ""}
👉 ${WEB_URL}/videos/${pass.videoId}`);
    return;
  }
  const dispatched = await dispatchNextRender({ resumeId: pass.videoId }).catch(() => false);
  if (!dispatched) {
    console.log(`  Video #${pass.videoId}: chưa đẩy được lượt kế — chờ daily nhặt lại từ hàng đợi`);
    return;
  }
}

export type RenderAdmission = { waitIfPaused?: boolean };

/** Kết quả `renderVideo` khi hoãn claim vì ngân sách tiến trình đã cạn: video giữ `queued`, chưa dựng gì. */
export const LIFE_CLAIM_DEFERRED = "deferred";

/** Job render.yml dựng xong/dừng một video → đẩy video kế của cùng kênh khi còn dung lượng. Lỗi chỉ log. */
async function startNextInChannel(videoId: number): Promise<void> {
  try {
    const [row] = await db().select({ channel: series.channel }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(videos.id, videoId));
    if (!row || await studioAiPaused()) return;
    const next = await dispatchNextRender({ channel: row.channel });
    if (next) console.log(`▶ Đã đẩy job dựng video kế của kênh ${row.channel}: #${next}`);
  } catch (e) {
    console.warn("⚠ Không đẩy được video kế của kênh:", e instanceof Error ? e.message : e);
  }
}

/**
 * Video còn mục chờ extension vẽ trong chế độ vẽ web: không claim, không đốt LLM/giọng lặp lại.
 * @param videoId - video
 * @returns true nếu phải chờ
 */
async function isWaitingForWebArtist(videoId: number): Promise<boolean> {
  if (!(await webArtistPrimary())) {
    return false;
  }

  const state = await webArtistQueueState(videoId);

  return state.pending > 0;
}

/**
 * Dựng một video. Chỉ nhánh truyện đời (`renderLifeVideo`) chạy trong ngữ cảnh gom ảnh chờ extension vẽ vì chỉ nơi đó hứng sentinel
 * chờ vẽ; nhánh lịch sử và nhánh trả về của chủ kênh vẽ ảnh ngay như công cụ phụ.
 * @param videoId - video
 * @param admission - điều kiện nhận video
 * @returns kết quả của lượt dựng
 */
export async function renderVideo(videoId: number, admission: RenderAdmission = {}) {
  // Key dán trên trang Cài đặt AI (lưu DB) — dùng được ngay mà không cần thêm GitHub Secrets.
  await loadSecrets(true);
  if (admission.waitIfPaused) await waitForStudioAi();
  else if (await studioAiPaused()) return;
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v) throw new Error(`Không có video #${videoId}`);
  if (v.meta?.compilation) return (await import("./compile")).holdCompilationForRework(videoId);

  const elderRewriteHeld = sql<boolean>`exists (
    select 1 from videos held where held.chapter_id=${chapters.id} and held.meta->>'slimRewriting'='true'
    and held.meta->>'elderRewriteState' in ('pending','generating','awaiting_approval')
  )`;
  const [c] = await db().select({ ...getTableColumns(chapters), elderRewriteHeld }).from(chapters).where(eq(chapters.id, v.chapterId));
  if (v.meta?.slimRewriting || c.elderRewriteHeld) {
    console.log(`⏸ Video #${videoId}: chương đang chờ viết lại hoặc chờ chủ kênh duyệt.`);
    return LIFE_CLAIM_DEFERRED;
  }

  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  const ownRenderer = ownRendererMessage(s);
  if (ownRenderer) {
    throw new Error(`Video #${videoId}: ${ownRenderer}`);
  }

  if (isLifeStory(s)) {
    const evidenceIssues = renderBlockingIssues(c, videoId, v.meta?.editorialApproval);
    if (evidenceIssues.length) {
      const reason = evidenceIssues.join(" ");
      await db().update(videos).set({ status: LIFE_ELDER_REWRITE_HOLD_STATUS, error: reason }).where(and(eq(videos.id, videoId), eq(videos.status, LIFE_ELDER_UNCLAIMED_STATUS), sameHeldRevision(v.meta?.heldRevision)));
      console.warn(reason);

      return LIFE_CLAIM_DEFERRED;
    }
    const previousWarning = v.meta?.narratorMismatchWarning;
    await warnFemaleFirstPersonNarration({ videoId, chapterNumber: c.number, content: c.content, previousWarning });
  }

  const renderStartedAt = Date.now();
  // Video lịch sử có đường dựng riêng (bản đồ, địa hình 3D three.js, tranh tư liệu, giọng VieNeu Thanh Bình). Nút "Render lại"
  // và daily gọi renderVideo chung → trước đây #10000 bị dựng như truyện (ảnh AI tĩnh). Chuyển hẳn sang đường lịch sử.
  if (isHistoryStory(s)) {
    const { buildHistoryVideo } = await import("./history-script");
    await buildHistoryVideo(videoId, false, admission);
    return;
  }
  if (v.meta?.qcReturn?.note && await (await import("./manual-render")).runOwnerReturn(videoId, v.meta.qcReturn.sourceAssetId)) return;

  return gatherWebImages(() => renderLifeVideo({ videoId, v, c, s, renderStartedAt }));
}

async function isWaitingOnBrowser({ videoId, story }: { videoId: number; story: typeof series.$inferSelect }) {
  if (await isWaitingForWebArtist(videoId)) {
    console.log(`🎨 Video #${videoId}: còn ảnh chờ extension vẽ — để nguyên hàng đợi, vẽ đủ sẽ tự dựng.`);

    return true;
  }

  const isAwaitingCopy = isLifeStory(story) && await isAwaitingWebText({ videoId });
  if (isAwaitingCopy) {
    console.log(`✍ Video #${videoId}: còn chờ tiêu đề/mô tả từ browser — để nguyên hàng đợi.`);
  }

  return isAwaitingCopy;
}

async function resolveMetadata({ videoId, storyHash, life, slots, source }: { videoId: number; storyHash: string; life: boolean; slots: MetadataSlots; source: Parameters<typeof videoMeta>[0] }) {
  const prepared = life ? await preparedWebMeta({ videoId, storyHash }) as Awaited<ReturnType<typeof videoMeta>> | null : null;
  if (prepared) {
    return { m: prepared, isWebMeta: true, model: WEB_TEXT_MODEL };
  }

  const generated = await cachedMetadata(slots, () => videoMeta(source));

  return { m: generated, isWebMeta: false, model: textProvider().lastModel };
}

type RenderMetadata = Awaited<ReturnType<typeof resolveMetadata>>["m"];
type LifeThumb = Awaited<ReturnType<typeof lifeThumbnails>>[number];

interface StoredReleaseSource {
  video: typeof videos.$inferSelect;
  approved: VideoMeta | null;
  hasWebArtQueue: boolean;
  recording: RecordedNarration | null;
}

interface LifeSourceInput {
  chapter: Chapter;
  elderNarrator: ReturnType<typeof lifeElderNarrator>;
  voice: string;
  tempo: number;
  recording: RecordedNarration | null;
}

type EngineReading = Parameters<typeof narrateUsingEngines<TtsEngine, Narration>>[0];

interface NarrationSource {
  recording: RecordedNarration | null;
  dir: string;
  reading: EngineReading;
}

interface ApprovedCaptionsInput {
  approved: VideoMeta | null;
  approvedThumbs: LifeThumb[] | null;
  copy: RenderMetadata;
  elderAudience: boolean;
}

interface LifeThumbsInput {
  input: LifeThumbnailsInput;
  isLife: boolean;
  approvedThumbs: LifeThumb[] | null;
}

function lifeApprovedCopy({ story, meta }: { story: Series; meta: VideoMeta | null }): VideoMeta | null {
  return isLifeStory(story) ? approvedCopyOf(meta) : null;
}

function keepsStoredRelease({ video, approved, hasWebArtQueue, recording }: StoredReleaseSource): boolean {
  const isPublished = Boolean(video.youtubeVideoId);
  const isThumbnailApproved = hasApprovedThumbnail({ approved, assets: video.assets });
  const hasDrawnFiles = hasWebArtQueue || isThumbnailApproved;
  const hasOwnerFiles = hasDrawnFiles || recording !== null;

  return isPublished || hasOwnerFiles;
}

async function lifeRecording({ video, story, content }: { video: typeof videos.$inferSelect; story: Series; content: string }): Promise<RecordedNarration | null> {
  if (!isLifeStory(story)) {
    return null;
  }

  const recording = await loadRecordedNarration({ videoId: video.id, content });
  const isRadio = usesRadioFormat({ visualFormat: video.visualFormat, series: story });
  if (recording && !isRadio) {
    throw new Error(`Bản thu của chủ kênh chỉ dùng cho video radio (video #${video.id}).`);
  }

  return recording;
}

function needsVoiceCast({ life, recording }: { life: boolean; recording: RecordedNarration | null }): boolean {
  return life && recording === null;
}

function lifeRenderSource({ chapter, elderNarrator, voice, tempo, recording }: LifeSourceInput): string {
  const recordedAsset = recording ? [recording.audioAssetId] : [];

  return JSON.stringify([chapter.content, elderNarrator, voice, tempo, ...recordedAsset]);
}

async function narrationOf({ recording, dir, reading }: NarrationSource): Promise<{ engine: Pick<TtsEngine, "name" | "prefix" | "narrator">; result: Narration }> {
  if (!recording) {
    return narrateUsingEngines(reading);
  }

  const result = await restoreRecordedNarration({ recording, dir });
  const engine = { name: "VieNeu", prefix: VIENEU_PREFIX, narrator: recording.voice };

  return { engine, result };
}

function skipsSeoCache({ copy, approved }: { copy: RenderMetadata; approved: VideoMeta | null }): boolean {
  const hasIssues = Boolean(copy.metadataIssues);

  return hasIssues || approved !== null;
}

function ownerApprovalMark(approved: VideoMeta | null): Pick<VideoMeta, "ownerCopyApprovedAt"> {
  return approved ? { ownerCopyApprovedAt: approved.ownerCopyApprovedAt } : {};
}

function throwIfApprovedCaptionsUnprintable({ approved, approvedThumbs, copy, elderAudience }: ApprovedCaptionsInput): void {
  const redrawsApproved = approved !== null && approvedThumbs === null;
  if (!redrawsApproved) {
    return;
  }

  for (const field of LIFE_CAPTION_FIELDS) {
    const suggestedText = copy[field] ?? copy.thumbnailText;
    const publicationAudited = isCaptionAudited(copy, field);
    lifeThumbnailCaption({ title: copy.title, suggestedText, publicationAudited, elderAudience });
  }
}

async function prepareLifeThumbs({ input, isLife, approvedThumbs }: LifeThumbsInput): Promise<{ lifeThumbs: LifeThumb[]; primary: LifeThumb | undefined }> {
  const drawsThumbs = isLife && !approvedThumbs;
  const drawn = drawsThumbs ? await lifeThumbnails(input) : [];
  const lifeThumbs = approvedThumbs ?? drawn;
  const primary = lifeThumbs.find((t) => t.id === DEFAULT_THUMB) ?? lifeThumbs.at(0);
  if (input.narrator && !primary) {
    throw new Error("Thiếu thumbnail người kể đã xác thực cho bản xuất truyện đời.");
  }

  if (primary && !approvedThumbs) {
    await copyFile(primary.file, path.join(input.dir, PRIMARY_THUMB_FILE));
  }

  return { lifeThumbs, primary };
}

/** Dữ liệu `renderVideo` đã đọc để nhánh truyện đời dựng tiếp. */
type LifeRenderInput = {
  /** Video đang dựng. */
  videoId: number;
  /** Hàng video đã đọc. */
  v: typeof videos.$inferSelect;
  /** Chương của video. */
  c: typeof chapters.$inferSelect;
  /** Bộ truyện của chương. */
  s: typeof series.$inferSelect;
  /** Mốc bắt đầu lượt dựng (ms), để đo thời lượng. */
  renderStartedAt: number;
};

/** Nhánh truyện đời của `renderVideo`: claim, vẽ/gom ảnh chờ extension, dựng và đăng. */
async function renderLifeVideo({ videoId, v, c, s, renderStartedAt }: LifeRenderInput) { // clean-scan-allow: hàm điều phối render có từ trước (354 dòng); tách là việc riêng
  if (shouldDeferLifeClaim({ life: isLifeStory(s), startedAt: RENDER_PROCESS_STARTED_AT, now: Date.now() })) {
    console.log(`⏱ Video #${videoId}: job này đã hết ngân sách dựng — để nguyên hàng đợi, lượt kế (job riêng) dựng tiếp.`);
    return LIFE_CLAIM_DEFERRED;
  }
  if (await isWaitingOnBrowser({ videoId, story: s })) {
    return LIFE_CLAIM_DEFERRED;
  }
  const runUrl = crewRunUrl() ?? null;
  const heldRevision = v.meta?.heldRevision;
  const claimed = await claimRenderJob({ heldRevision, videoId, seriesId: s.id, channel: s.channel, episodeChapters: s.episodeChapters, runUrl });
  if (claimed.state === "full") {
    console.log(`⏸ Video #${videoId}: đã đủ số job đang dựng — giữ hàng đợi.`);
    return LIFE_CLAIM_DEFERRED;
  }
  if (claimed.state === "unavailable") {
    console.log(`⏭ Video #${videoId} không ở hàng đợi (đang được job khác render hoặc đã xong) — bỏ qua.`);
    return;
  }

  const track = new Tracker(videoId);
  // Giữ thư mục giữa các lần chạy (được cache trên Actions) để không tốn lại quota TTS/ảnh đã làm.
  const dir = path.resolve(`.render/video-${videoId}`);
  if (await claimRenderDir(dir, renderDirOwner(videoId, v.createdAt))) console.log(`  Thư mục cache video-${videoId} là của video khác trùng id — đã xoá, vẽ lại từ đầu`);
  const shortDir = path.join(dir, "short");
  await mkdir(shortDir, { recursive: true });
  /** Release của lần chạy này — lỗi giữa chừng (hết lượt/credit…) vẫn lưu phần giọng đã đọc. */
  let ttsRelease: number | null = null;
  // Ghi "ai làm gì, tới đâu" vào crew_jobs (spec §6) song song với Tracker cũ — khai báo TRƯỚC try để catch
  // chung ở cuối hàm đóng được (fail) mọi job còn "running" nếu lỗi rơi giữa hai bước start/done.
  const crewCtx: CrewJobCtx = { videoId, chapterId: v.chapterId, seriesId: c.seriesId, runUrl: runUrl ?? undefined };
  const openCrewJobs = new Map<CrewRoleId, CrewJobHandle>();
  const failedLongImages = new Map<unknown, Set<number>>();
  const startCrewJob = async (role: CrewRoleId) => {
    const job = await recorder.start(role, crewCtx);
    openCrewJobs.set(role, job);
    return job;
  };
  const finishCrewJob = async (role: CrewRoleId, summary: string, model?: string, output?: unknown) => {
    const job = openCrewJobs.get(role);
    openCrewJobs.delete(role);
    await job?.done({ summary, model, output });
  };
  try {
    console.log(`▶ Video #${videoId}: ${s.title} — chương ${c.number}`);
    // Hết quota ảnh đẹp thì chờ 7h sáng (lần chạy 00:17 UTC) thay vì ra video ảnh mờ Pollinations.
    // Video đã vẽ dở (ảnh nằm trong cache) thì cứ chạy: ảnh có sẵn không tốn quota, thiếu ảnh thì drawImage tự báo hết quota.
    const localImages = (await readdir(dir).catch(() => [] as string[])).filter((f) => /-img-\d+\.jpg$/.test(f)).length;
    // LUÔN bù ảnh còn thiếu từ release (--skip-existing) TRƯỚC khi ensureRelease xoá release: cache Actions có thể cũ hơn
    // release (job bị cắt giờ không kịp lưu cache), chỉ tin cache thì mất các ảnh vẽ sau lần lưu cache cuối.
    const totalImages = await restoreImages(videoId, dir, shortDir);
    if (totalImages > localImages) console.log(`  Lấy lại ${totalImages - localImages} ảnh có sẵn từ release — không vẽ lại`);
    const webImagesRestored = await restoreWebArtistImages(videoId, dir);
    if (webImagesRestored > 0) console.log(`  Lấy lại ${webImagesRestored} ảnh extension đã vẽ từ release`);
    const hasImages = totalImages > 0 || localImages > 0;
    if (!hasImages && !(await imagesReady())) throw new QuotaExhaustedError("Hết lượt vẽ ảnh (GPT gói Plus) — chờ lượt sau.");
    // Giọng đã trả tiền nằm trên release (saveTts) mà cache mất → tải về trước khi ensureRelease xoá release.
    const restoredTts = await restoreTts(videoId, dir);
    if (restoredTts) console.log(`  Lấy lại ${restoredTts} file giọng đã đọc từ release — không đọc lại (không tốn tiền)`);
    // Video đã lên YouTube thì giữ release cũ (thay dần từng file); chưa thì làm sạch để xem tiến độ từ đầu.
    const hasWebArtQueue = (await webArtistQueueState(videoId)).total > 0;
    const approvedCopy = lifeApprovedCopy({ story: s, meta: v.meta });
    const recording = await lifeRecording({ video: v, story: s, content: c.content });
    const keepsRelease = keepsStoredRelease({ video: v, approved: approvedCopy, hasWebArtQueue, recording });
    const releaseId = await ensureRelease(videoId, !keepsRelease);
    ttsRelease = releaseId;
    await dropSectionPreviews(videoId);
    if (s.episodeChapters > 0) {
      // QC đòi render lại từ đầu: bỏ video/đoạn/kế hoạch cảnh cũ (giọng TTS cache vẫn dùng lại) rồi dựng theo cách mới.
      if (v.meta?.forceRerender) {
        console.log("  Render lại từ đầu (bộ kiểm chất lượng yêu cầu)");
        for (const f of await readdir(dir).catch(() => [] as string[])) if (/^long(\.mp4|-seg|-segments|-shot|-group|-silent)|^scene-plan\.txt$/.test(f)) await rm(path.join(dir, f), { force: true });
      }
      await renderInternalChapter({ videoId, s, c, dir, track, releaseId, priorMeta: v.meta });
      // Chỉ trộn cờ vào meta hiện tại (render vừa ghi meta mới — đừng ghi đè bằng bản đọc lúc đầu).
      if (v.meta?.forceRerender) await db().update(videos).set({ meta: sql`${videos.meta} || '{"forceRerender": false}'::jsonb` }).where(eq(videos.id, videoId));
      return;
    }
    /** Kênh chuyện đời: truyện độc lập, prompt/ảnh/SEO riêng (src/lib/story/life.ts). */
    const life = isLifeStory(s);
    // Chuyện đời hay được sửa tay rồi render lại: cache meta/cảnh gắn với nội dung truyện để bản sửa không dùng lại meta cũ.
    const elderNarrator = life ? lifeElderNarrator(c) : undefined;
    const narrationTempo = life ? LIFE_NARRATION_TEMPO : 1;
    const voice = life ? LIFE_NARRATOR_VOICE : s.ttsVoice;
    const renderSource = life ? lifeRenderSource({ chapter: c, elderNarrator, voice, tempo: narrationTempo, recording }) : c.content;
    const tag = life ? `-${createHash("sha1").update(renderSource).digest("hex").slice(0, 8)}` : "";
    if (life) {
      // Truyện đã sửa từ lần render trước → bỏ đoạn video/Short cũ; GIỮ ảnh đã vẽ (user chốt: không vẽ lại) và giọng tts-* (tự kiểm theo văn bản).
      const markFile = path.join(dir, "content.tag");
      const prev = await readFile(markFile, "utf8").catch(() => null);
      if (prev !== tag) {
        for (const f of await readdir(dir).catch(() => [] as string[])) {
          if (!/^tts-|^vidiq-|\.tag$|-img-\d+\.jpg$|^short$/.test(f)) await rm(path.join(dir, f), { recursive: true, force: true });
        }
        await mkdir(shortDir, { recursive: true });
        for (const f of await readdir(shortDir)) if (!/-img-\d+\.jpg$/.test(f)) await rm(path.join(shortDir, f), { recursive: true, force: true });
        console.log("  Truyện đã sửa — dựng lại giọng/video (giữ ảnh đã vẽ)");
      }
      await writeFile(markFile, tag);
    }

    // Mọi kênh đọc bằng VieNeu local (không rơi giọng cloud): người kể theo giới tính, nhân vật có thoại theo giới/tuổi.
    const longText = chapterNarration(c.content);
    // TTS_HOST=kaggle: đẩy giọng lên Kaggle ngay, đọc song song với các bước LLM bên dưới; join() ngay trước bước "Giọng đọc".
    const castsVoices = needsVoiceCast({ life, recording });
    const castScript = castsVoices ? await lifeVoiceScript(longText, dir, tag) : null;
    const sourceScript = castScript ? { ...castScript, narrator: LIFE_NARRATOR } : castScript;
    const renderRadio = usesRadioFormat({ visualFormat: v.visualFormat, series: s });
    const engines = narratorEngines({ life, history: isHistoryStory(s), voice, narrators: await loadNarrators(s.id) });
    const opening = await directedOpeningFor({ content: c.content, sourceScript, longText, choose: async (quotes) => {
      const selectionKey = createHash("sha256").update(JSON.stringify(quotes)).digest("hex").slice(0, 16);
      const hookFile = path.join(dir, `hook-line-${selectionKey}.json`);
      const system = promptText(PipelinePromptKey.MetaHookLineSystem);
      const pick = async () => {
        const result = await textProvider().generateJson({
          job: "hook-line-picker", tier: "cheap",
          system,
          prompt: JSON.stringify({ title: c.title, quotes }), schema: z.object({ index: z.number().int().min(0).max(quotes.length - 1) }),
        });

        return quotes[result.index];
      };
      const picked = await cached(hookFile, pick);

      return picked;
    } });
    const directed = opening?.script ?? sourceScript;
    const narratedStory = directed ? directed.turns.map(turn => stripTags(turn.text)).join("\n") : longText;
    const editTag = opening ? `${tag}-hook-${createHash("sha1").update(narratedStory).digest("hex").slice(0, 12)}` : tag;
    const narratorGender = voice === LIFE_TTS_VOICE_FEMALE ? "female" : "male";
    const primaryGroups = engines[0] ? directedVoiceGroups(directed, engines[0], narratorGender) : undefined;

    // ── AI Agent: tiêu đề, mô tả, kịch bản Short. Prompt ảnh làm sau khi có giọng đọc (chia cảnh theo thời gian).
    track.start("agent", { long: 2 });
    await startCrewJob("director");
    const textSource = { content: c.content, chapterTitle: c.title, elderProfile: c.elderProfile, meta: v.meta };
    const reviewedCopy = reviewedCopyOf(textSource);
    const publicationContext = life ? { ...await loadLifePublicationContext(s.channel), reviewedCopy } : undefined;
    const kaggleTts = castsVoices ? prefetchNarration({ engines, text: stripTags(longText), dir, groups: primaryGroups }) : null;
    // vidIQ (nếu có key): từ khóa thật cho tiêu đề/mô tả/tag. Cache để chạy lại không tốn credit.
    const seo = process.env.VIDIQ_API_KEY
      ? await cached(path.join(dir, "vidiq-keywords-vn.json"), async () => {
          track.log("agent", "vidIQ: nghiên cứu từ khóa theo thể loại (VN)");
          return keywordResearch(genreSeeds(s.genre));
        })
      : null;
    if (seo) track.log("agent", `vidIQ: từ khóa ${seo.keywords.slice(0, 5).map((k) => `${k.keyword} (${k.overall})`).join(", ")}`);
    const searchKeywords = seo?.keywords.map((k) => k.keyword) ?? [];
    // Mẫu tiêu đề/thumbnail đang ăn view (quét xu hướng trong 7 ngày) — không có thì SEO như cũ.
    const trendHints = seoHints(freshInsights(await loadTrends(s.channel)));
    const metadataSource = { series: s, chapter: c, seo: seo?.text, trends: trendHints, publication: publicationContext };
    const metaPrompt = metaRequest(metadataSource);
    const publicationTag = publicationContext
      ? createHash(RENDER_DIGEST_ALGORITHM).update(JSON.stringify([metaPrompt, publicationContext.channel])).digest(RENDER_DIGEST_ENCODING)
      : tag;
    const trackedMetaPrompt = clip(metaPrompt);

    track.set({ prompts: { meta: trackedMetaPrompt } });
    const pendingMetaFile = path.join(dir, PENDING_META_FILE);
    const metaSlots = { file: path.join(dir, `meta-v2${publicationTag}.json`), pending: pendingMetaFile, tag: publicationTag };
    const storyHash = storyHashOf(textSource);
    const { m: generatedMeta, isWebMeta, model } = await resolveMetadata({ videoId, storyHash, life, slots: metaSlots, source: metadataSource });
    const m = withApprovedCopy({ draft: generatedMeta, approved: approvedCopy });
    track.model("agent", model); /* clean-scan-allow: khoá bước của Tracker, cả file gọi bằng chuỗi */
    const options = life ? lifeTitleOptions(m.title, m.titleAlternatives) : [m.title, ...(m.titleAlternatives ?? [])].filter(Boolean);
    const titleTag = renderCacheTag({ publicationTag, storyHash, isWebMeta });
    const scoresName = life ? `vidiq-titles-${titleTag}.json` : "vidiq-titles-v2.json";
    const scoreCache = path.join(dir, scoresName);
    const titleChoices = m.metadataIssues ? [] : options;
    const scores = process.env.VIDIQ_API_KEY && titleChoices.length > 1 ? await cached(scoreCache, () => scoreTitles(options)) : null;
    const chosen = chooseVideoTitle({ life, aiTitle: m.title, options, scores, keywords: searchKeywords });
    const { title } = chosen;
    const seoInfo: VideoMeta["seo"] = chosen.seo;
    const scoreLog = seoInfo?.titleOptions?.map((x) => `${x.score ?? "?"} — ${x.title}`).join(" | ");
    if (scoreLog) track.log("agent", `vidIQ chấm tiêu đề: ${scoreLog}`.slice(0, 600));
    track.tick("agent", "long", `Tiêu đề: ${title}`);
    const draft: VideoMeta = {
      lifeMetadataVersion: publicationContext?.playbook.version,
      metadataIssues: m.metadataIssues,
      lifePublicationAudit: m.lifePublicationAudit,
      thumbnailText: m.thumbnailText,
      thumbnailTextConfront: m.thumbnailTextConfront,
      thumbnailTextReversal: m.thumbnailTextReversal,
      title: title.length > 100 ? `${title.slice(0, 97)}…` : title,
      description: life ? m.description : `${m.description}\n\n${AI_NOTE}`,
      tags: m.tags,
      shortTitle: m.shortTitle,
      shortDescription: m.shortDescription,
      ...(seoInfo ? { seo: seoInfo } : searchKeywords.length ? { seo: { keywords: searchKeywords } } : {}),
    };
    // Magic fill: điểm SEO tổng < 90 thì AI sửa đúng tiêu chí đang mất điểm (tối đa 3 lượt). Cache để chạy lại không tốn lượt.
    const seoContext = { channel: s.channel, seriesTitle: life ? c.title : s.title, chapterNumber: c.number, chapterTitle: c.title, summary: c.summary, life };
    const seoOptions = { rounds: life ? 0 : undefined, log: (message: string) => track.log("agent", message) };
    const seoCache = path.join(dir, `meta-seo-v2${titleTag}.json`);
    const optimize = () => optimizeMeta(draft, seoContext, seoOptions);
    const fixed = skipsSeoCache({ copy: m, approved: approvedCopy }) ? await optimize() : await cached(seoCache, optimize);
    // Chuyện đời: nền nhạc cảm xúc ghép nhiều bài (chủ kênh 20/11/2026 muốn có nhạc; trước đó 18/11 chốt không nhạc).
    let music = life ? null : await pickMusic(videoId);
    // Ghi công nhạc nền (bắt buộc với CC BY) — gắn sau bước tối ưu SEO để AI không xoá mất.
    const credit = music ? musicCredit(music) : "";
    const publicationMeta = credit
      ? { ...fixed.meta, description: `${fixed.meta.description}\n\n${credit}`, shortDescription: `${fixed.meta.shortDescription}\n\n${credit}` }
      : fixed.meta;
    let meta: VideoMeta = { ...publicationMeta, ...approvedRewriteMarker(v.meta), ...ownerApprovalMark(approvedCopy) };

    track.log("agent", fixed.rounds ? `Điểm SEO: ${fixed.from} → ${fixed.score} sau ${fixed.rounds} lượt tối ưu` : `Điểm SEO: ${fixed.score} (đạt)`);
    const keepsPublishedCopy = v.youtubeVideoId && m.metadataIssues?.length;
    const publishedMeta = keepsPublishedCopy ? v.meta : null;
    if (publishedMeta) track.log("video", "Metadata mới chưa đạt — giữ tiêu đề/mô tả/thẻ đang đăng trên YouTube");
    const keepsMeta = publishedMeta ? keepPublishedCopy(meta, publishedMeta) : meta;
    const storedMeta = carryTrueLifeMeta({ meta: keepsMeta, priorMeta: v.meta });
    await db().update(videos).set({ meta: storedMeta }).where(eq(videos.id, videoId));
    const approvedThumbs = await restoreApprovedThumbs({ approved: approvedCopy, assets: v.assets, releaseId, dir });
    throwIfApprovedCaptionsUnprintable({ approved: approvedCopy, approvedThumbs, copy: m, elderAudience: Boolean(elderNarrator) });

    // ── Giọng đọc
    const ttsOutcome = await kaggleTts?.join();
    track.start("tts", { long: ttsChunks(longText).length });
    await startCrewJob("voice");
    track.log("tts", `Giọng ${voice}`);
    console.log("● Video dài: đọc giọng");
    const onLong = (i: number, total: number) => track.tick("tts", "long", `Đoạn ${i + 1}/${total}`);
    // Phân vai theo kịch bản AI đạo diễn (chuyện đời); không có kịch bản → một giọng người kể. Hết bộ máy → VoiceUnavailableError.
    const picked = await narrationOf({ recording, dir, reading: {
      engines,
      onSkipped: (skipped, error) => track.warn("tts", `${skipped.name} không dùng được (${error.message}) — thử bộ máy kế tiếp`),
      attempt: (candidate) => recordLocalJob({ job: "voice", model: candidate.name }, async () => {
        const narratorVoice = `${candidate.prefix}${candidate.narrator}`;
        const groups = candidate === engines[0] ? primaryGroups : directedVoiceGroups(directed, candidate, narratorGender);
        let narration: Narration;
        if (groups?.length) {
          track.log("tts", `${candidate.name}: ${groups.length} lượt lời có phân vai, ngừng khi đổi giọng`);
          track.total("tts", "long", groups.length);
          narration = await narrateScript(groups, dir, narratorVoice, onLong, LONG_CUE_CHARS, narrationTempo);
        } else {
          track.log("tts", `Giọng ${candidate.name} ${candidate.narrator} (một giọng — không có kịch bản phân vai)`);
          const spokenText = life ? stripTags(longText) : longText;
          const tempo = life ? narrationTempo : NARRATION_TEMPO;
          narration = await narrate(spokenText, dir, narratorVoice, onLong, LONG_CUE_CHARS, tempo);
        }
        // Màn Studio hiện đúng bộ máy + giọng đã đọc.
        track.model("tts", `${candidate.name} · ${candidate.narrator}`);
        return narration;
      }),
    } });
    const { engine } = picked;
    let long = picked.result;
    await resetVoiceFailStreak(videoId);
    track.set({ narrationSeconds: long.seconds });
    if (!primaryGroups && ttsOutcome?.alignmentDownloaded && engine.name === "VieNeu") {
      long = await withAlignedCues({
        narration: long, dir, voice: `${engine.prefix}${engine.narrator}`, text: stripTags(longText), tempo: narrationTempo,
      });
    }
    if (ivoiReusedCount()) console.log(`  ivoi: ${ivoiReusedCount()} đoạn lấy lại từ job đã trả tiền — không đọc lại`);
    const lifeHookSeconds = lifeHookSecondsFor({ opening, content: c.content, cues: long.cues, warn: (message) => track.warn("tts", message) });
    if (opening) track.log("tts", `Thoại mở đầu 0–${lifeHookSeconds.toFixed(1)}s: ${opening.quote}`);
    await saveTts(videoId, releaseId, dir).catch((e) => console.warn("⚠ Lưu giọng vào release lỗi:", e instanceof Error ? e.message : e));
    const recordedRadioMedia: Record<string, number> = {};
    const voicePreview = await previewAudio(long.audio, path.join(dir, "narration.m4a"));
    const voiceAssetId = await uploadPreview(videoId, releaseId, voicePreview);
    if (renderRadio && voiceAssetId) {
      recordedRadioMedia[path.basename(voicePreview)] = voiceAssetId;
    }
    track.finish("tts");
    // Ghi bộ máy đã đọc (VieNeu / ivoi / Gemini) để đo chất lượng giọng theo từng video sau này.
    meta = { ...meta, ttsEngine: ttsEngineId(engine), ...(life ? { lengthVariant: lifeLengthVariant(c.number) } : {}) };
    await finishCrewJob("voice", `Đọc ${Math.round(long.seconds)} giây`, ttsEngineId(engine));

    if (renderRadio) {
      track.start(IMAGE_PROGRESS_NODE);
      await startCrewJob(IMAGE_ARTIST_ROLE);
    }
    const backdropChannelName = elderNarrator ? publicationContext?.channel.name : undefined;
    const backdropRules = publicationContext?.playbook.thumbnailRules;
    const backdropInput = { dir, m, narrator: elderNarrator, channelName: backdropChannelName, number: c.number, title: meta.title, thumbnailRules: backdropRules, log: (t: string) => track.warn("images", t) };
    const loadWebBackdrops = async () => (life && !approvedThumbs ? lifeThumbnailRequests(backdropInput) : []);
    const recordedNarrator = recording?.narrator;
    const radio = renderRadio ? await prepareOrGatherWebImages(() => prepareRadioAssets({
      dir, story: narratedStory, recordedNarrator,
      seconds: long.seconds, cues: long.cues, log: (message) => track.log(IMAGE_PROGRESS_NODE, message),
    }), loadWebBackdrops) : undefined;
    if (radio && releaseId) {
      const portraitId = await uploadPreview(videoId, releaseId, radio.portrait);
      if (portraitId) {
        recordedRadioMedia[path.basename(radio.portrait)] = portraitId;
      }
    }
    const planTag = radio ? `${editTag}-radio` : editTag;
    const n = life ? Math.min(LIFE_MAX_IMAGES, Math.max(6, Math.round(long.seconds / LIFE_IMAGE_SECONDS))) : imageCount(long.seconds, false);
    const planSceneImages = life && !radio;
    const pacingVersion = planSceneImages ? await choosePacingVersion({ dir, editTag, log: (msg) => track.log("agent", msg) }) : 2;
    const directedPlan = planSceneImages ? await planLifeScenes({ dir, tag: editTag, contentTag: tag, legacyStories: () => sourceScript && openingVariantScripts(sourceScript, longText).map((variant) => variant.turns.map((turn) => stripTags(turn.text)).join("\n")) || [], story: narratedStory, characterLook: m.characterLook, narration: long, targetScenes: lifeSceneTarget({ seconds: long.seconds, version: pacingVersion }), pacingVersion, track }) : null;
    const longScenes = radio ? radioSceneTimeline({ segments: radio.segments, cues: long.cues }) : directedPlan?.scenes ?? splitScenes(long.cues, n, long.seconds);
    const sceneTexts = longScenes.map((scene) => scene.text);
    const sceneCache = path.join(dir, `long-scenes-${n}${editTag}.json`);
    const longPrompts = radio ? radio.segments.map(({ query }) => ({ prompt: query, action: false, hero: false })) :
      directedPlan?.prompts ?? (await cached(sceneCache, () => scenePrompts(m.characterLook, sceneTexts, life)));

    if (!radio) {
      const sceneRequest = scenesRequest(m.characterLook, sceneTexts, life);
      const trackedScenes = clip(sceneRequest);
      const prompts = { meta: trackedMetaPrompt, scenes: trackedScenes };
      track.set({ prompts });
      const splitTag = life ? `split${editTag}` : "split";
      const cacheTag = directedPlan ? lifePlanTag({ version: pacingVersion, editTag }) : splitTag;
      await matchImagesToPlan(dir, cacheTag, (msg) => track.log("images", msg));
      await savePlanCache(videoId, releaseId, dir).catch((error: unknown) => console.warn("⚠ Lưu kế hoạch cảnh vào release lỗi:", error));
    }
    track.tick("agent", "long", `${longScenes.length} prompt cảnh video dài${directedPlan ? " (đạo diễn AI)" : ""}`);
    track.model("agent", textProvider().lastModel);
    track.finish("agent");
    // Ghi kèm giây bắt đầu/kết thúc mỗi cảnh (nén dạng cột, xem `pipeline/crew/director-shots.ts`) — Analyst (spec
    // §9) đọc lại lượt `director` này để map điểm rơi giữ chân về shot/lời kể SAU KHI render xong (EDL của
    // film-editor không còn mang theo nữa — review round 2: cộng gộp vào `output` của film-editor làm vượt
    // `capOutput`, video dài 1000+ shot mất luôn cả EDL).
    await finishCrewJob("director", `Tiêu đề: ${title}; ${longScenes.length} cảnh${directedPlan ? " (đạo diễn AI)" : ""}`, textProvider().lastModel, compactDirectorShots(longScenes, long.cues));

    const scene = (sc: { start: number; end: number; text: string }, p: ScenePrompt, i: number) => ({
      i, start: sc.start, end: sc.end, text: sc.text.slice(0, 400), prompt: p.prompt, action: p.action,
    });
    track.set({
      scenes: { long: longScenes.map((sc, i) => scene(sc, longPrompts[i], i)), short: [] },
    });

    // ── Vẽ ảnh + dựng video chạy đan xen: shot nào có ảnh là dựng luôn.
    const imagesUsed = radio?.imagesUsed ?? longScenes.length;
    if (radio) {
      track.total(IMAGE_PROGRESS_NODE, LONG_VIDEO_PROGRESS, imagesUsed);
    } else {
      track.start(IMAGE_PROGRESS_NODE, { long: imagesUsed });
    }
    const imageArtist = openCrewJobs.get(IMAGE_ARTIST_ROLE) ?? await startCrewJob(IMAGE_ARTIST_ROLE);

    if (radio) {
      for (let image = 0; image < imagesUsed; image++) {
        track.tick(IMAGE_PROGRESS_NODE, LONG_VIDEO_PROGRESS);
      }
    }
    if (runUrl && imageArtist.recordedId != null) {
      track.set({ sceneMatrix: { runUrl, imageJobId: imageArtist.recordedId } });
    }
    track.start("video");
    // AI vẽ thực sự đã dùng (Cloudflare, rồi DeepInfra khi hết quota…) — hiện trên node Vẽ ảnh và trang Hạn mức AI.
    const imageModels = new Set<string>();
    const hooks = (which: "long" | "short") => {
      const label = which === "long" ? "Dài" : "Short";
      const sceneHooks = {
        image: async (i: number, file: string, model?: string) => {
          if (model && !imageModels.has(model)) {
            imageModels.add(model);
            track.model("images", [...imageModels].map((m) => m.replace(/^@cf\/[^/]+\/|^black-forest-labs\//, "")).join(" + "));
          }
          await uploadScenePreview({ videoId, releaseId, file, which, index: i, track });
          track.tick("images", which, `${label} · ảnh ${i + 1} xong`);
        },
        shots: (count: number) => track.total("video", which, count),
        shot: () => track.tick("video", which),
        log: (text: string) => track.log("video", `${label}: ${text}`),
      };

      return sceneHooks;
    };
    // Film Editor (spec §7.1, chỉ chuyện đời — lịch sử có đường riêng ở history-transitions.ts): một shot/ảnh (scene) của
    // video dài, xin EDL rồi lưu lại để renderer (planLongShots) thực thi máy quay/chuyển cảnh theo đúng bản dựng này.
    // Bài AI đã duyệt của kênh, tải MỘT lần cho video; mood nào chưa có bài (hoặc tải lỗi) thì lùi kho Kevin MacLeod.
    const aiTracksByMood = life ? await approvedTracksByMood("chuyen-doi") : {};
    let longEdl: Edl | undefined;
    let prepareCrew: Parameters<typeof buildVideo>[0]["prepareCrew"];
    if (life) {
      const crew = { channel: "chuyen-doi" as const, recorder, ctx: crewCtx };
      const edited = await runLifeFilmEditor({ scenes: longScenes, cues: long.cues, seconds: long.seconds, dir, tag: planTag, recorder, ctx: crewCtx });
      longEdl = await refineEdlForRetention({ ...crew, edl: edited, shots: lifeDirectorShots(longScenes), script: c.content, cues: long.cues, seconds: long.seconds });
      longEdl = { ...longEdl, music: scoreLifeHook(longEdl.music, lifeHookSeconds, long.seconds) };
      const retained = longEdl;
      if (!radio && await shouldPrepareCrewMedia(retained)) {
        prepareCrew = async (frames) => {
          const media = await prepareCrewMedia({ ...crew, edl: retained, frames, artistFrames: frames, dir, videoId });
          longEdl = media.edl;
          return { edl: media.edl, clips: new Map(frames.flatMap(({ shotId }, index) => {
            const file = media.clips.get(shotId);
            return file ? [[index, file] as const] : [];
          })) };
        };
      }
    }
    const imageLessons = await lessonsFor({ role: "image-artist", channel: s.channel });
    if (longEdl) music = await renderLifeScore({ dir, music: longEdl.music, seconds: long.seconds, aiTracksByMood });
    const generatedSfx = longEdl ? await generatedSfxTrack({ dir, events: longEdl.sfx, seconds: long.seconds, synthesizeMissing: true }) : null;
    const sceneBody: Parameters<typeof buildVideo>[0] = {
      dir, name: "long", narration: long, prompts: longPrompts, scenes: longScenes, imageLessons,
      w: 1920, h: 1080, imgW: 1280, imgH: 768, ...LIFE_LONG_CAPTION,
      // Chuyện đời vào thẳng biến cố — không thẻ tên kênh/số chương ở đầu video.
      titleCard: life ? undefined : `${s.title}\n\nChương ${c.number}: ${c.title}`,
      // Chuyện đời: nhạc nhỏ dưới giọng, tự hạ khi kể (không có bài nào thì chỉ giọng).
      music, sfx: generatedSfx?.file, noMusic: life && !music, ...(life ? { musicGain: 1, duck: true, shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES, edl: longEdl, pauseWhen: () => lifeBudgetExceeded(RENDER_PROCESS_STARTED_AT, Date.now()) } : {}),
      on: { ...hooks("long"), imageFailure: (index, error) => {
        const indices = failedLongImages.get(error) ?? new Set<number>();
        indices.add(index);
        failedLongImages.set(error, indices);
      } }, prepareCrew,
    };
    const channel = channelProfile(s.channel).youtubeTitle ?? s.title;
    const sfx = generatedSfx?.file;
    if (radio && releaseId) {
      for (const [name, source] of [["radio-music.m4a", music], ["radio-sfx.m4a", sfx]] as const) {
        if (!source) {
          continue;
        }

        const stem = path.join(dir, name);
        await ffmpeg(["-i", source, "-vn", "-c:a", "aac", "-b:a", "160k", stem]);
        const stemId = await uploadPreview(videoId, releaseId, stem);
        if (stemId) {
          recordedRadioMedia[name] = stemId;
        }
      }
    }
    if (await webArtistPrimary()) {
      const sceneRequests = radio ? [] : longPrompts.map((scenePrompt, index) => ({
        file: path.join(dir, `long-img-${index}.jpg`),
        prompt: withCrewLessons({ text: scenePrompt.prompt, lessons: imageLessons }),
        width: sceneBody.imgW,
        height: sceneBody.imgH,
      }));
      const thumbnailBackdrops = await loadWebBackdrops();
      await holdForWebArtist([...sceneRequests, ...thumbnailBackdrops]);
    }
    const longVideo = radio ? await renderRadioBody({
      dir, assets: radio, channel, narration: long, previews: { videoId, releaseId, track }, music, musicGain: 1, duck: true, noMusic: !music, sfx,
    }) : await buildVideo(sceneBody);

    // Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3, chỉ chuyện đời — lịch sử có đường riêng ở
    // history-revision.ts) chạy TRƯỚC khi nối mở đầu kiểu Short: chuyện đời không có cold open trong EDL, mốc
    // QC phải khớp 1-1 với `longScenes`/`long` (thân truyện), không lệch bởi đoạn mở đầu nối thêm sau.
    let keptLong = longVideo.out;
    let measuredLong = long.seconds;
    let qcProblems: string[] = [];
    let qcDecision: QcDecision = "held";
    let qc: VideoQc | null = null;
    if (planSceneImages) {
      const { runLifeRevision } = await import("./life-revision");
      const returnNote = v.meta?.qcReturn?.note;
      const actions = longPrompts.map(prompt => Boolean(prompt.action));
      const provider = textProvider();
      const revised = await runLifeRevision({
        videoId, title, file: longVideo.out, scenes: longScenes, actions, narration: long, edl: longEdl!,
        dir, name: sceneBody.name, w: sceneBody.w, h: sceneBody.h, ...LIFE_LONG_CAPTION, shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES,
        imgOf: (i) => path.join(dir, `long-img-${i}.jpg`),
        motionClips: longVideo.appliedCrewClips,
        recorder, provider, returnNote,
      });
      keptLong = revised.file;
      measuredLong = revised.measured;
      qcProblems = revised.problems;
      qcDecision = revised.decision;
      qc = revised.qc;
    }

    const fullCues = long.cues;
    const fullSeconds = measuredLong;

    console.log("● Thumbnail");
    track.log("images", "Vẽ thumbnail");
    await startCrewJob("graphic");
    // Không chấm được (không có vidIQ/YouTube) thì đăng phương án (a); (a) cũng là thumbnail.jpg.
    const thumbnailRules = publicationContext?.playbook.thumbnailRules;
    const channelName = elderNarrator ? publicationContext?.channel.name : undefined;
    const thumbsInput = { dir, m, narrator: elderNarrator, channelName, number: c.number, title: meta.title, thumbnailRules, log: (t: string) => track.warn("images", t) };
    const { lifeThumbs, primary } = await prepareLifeThumbs({ input: thumbsInput, isLife: life, approvedThumbs });
    const lifeCaption = life && !approvedThumbs ? lifeThumbnailCaption({ title: meta.title, suggestedText: m.thumbnailText, publicationAudited: isCaptionAudited(m, LifePublicationField.ThumbnailText), elderAudience: Boolean(elderNarrator) }) : undefined;
    const thumbText = lifeCaption?.join(" ") ?? m.thumbnailText;
    const legacyLifeCaption = life && !m.lifePublicationAudit;
    meta = legacyLifeCaption && !m.passedCaptionFields ? { ...meta, thumbnailText: primary?.caption ?? thumbText } : meta;
    meta = { ...meta, ...printedCaptionPatch(m.passedCaptionFields, lifeThumbs) };
    const firstSceneImage = path.join(dir, "long-img-0.jpg");
    const existingScene = planSceneImages ? firstSceneImage : undefined;
    const thumb = primary
      ? path.join(dir, PRIMARY_THUMB_FILE)
      : await thumbnail(dir, `${m.thumbnailPrompt}, ${m.characterLook}`, thumbText, { lifeCaption, src: existingScene }).catch(async (e) => {
          if (existingScene) {
            throw e;
          }

          console.warn("⚠ Thumbnail AI lỗi, dùng ảnh đầu video:", e instanceof Error ? e.message : e);
          track.warn("images", "Thumbnail AI lỗi — dùng ảnh đầu video");
          const cover = radio ? "radio-thumb-frame.jpg" : "long-img-0.jpg";
          const src = path.join(dir, cover);

          if (radio) {
            await ffmpeg(["-i", longVideo.out, "-frames:v", "1", src]);
          }

          const fallback = thumbnail(dir, "", thumbText, { src, lifeCaption });

          return fallback;
        });
    await finishCrewJob("graphic", primary ? "Thumbnail chọn từ ảnh truyện" : "Thumbnail AI vẽ");
    track.finish("images");
    const imageSummary = radio
      ? `Radio: ${imagesUsed} ảnh cho thân truyện, ${radio.segments.length} đoạn nền.`
      : `Vẽ ${longScenes.length} ảnh (${[...imageModels].join(", ") || "cache"})`;
    await finishCrewJob(IMAGE_ARTIST_ROLE, imageSummary, [...imageModels][0]);
    // Mô tả đủ checklist vidIQ: mục lục theo mốc giọng đọc thật, link danh sách phát / chương trước, hashtag.
    const pl = life ? null : await seriesPlaylist(s.id);
    const descriptionContext = {
      segments: segmentsFromCues(fullCues, fullSeconds), seriesId: s.id, chapterNumber: c.number,
      keywords: meta.seo?.keywords, links: pl ? [`📜 Nghe trọn bộ theo thứ tự: ${playlistUrl(pl)}`] : [], standaloneLife: life,
    };
    meta = await enrichDescription(meta, descriptionContext);
    if (longEdl) {
      const musicFiles = lifeMusicPlan(longEdl.music, long.seconds, aiTracksByMood).map(({ file }) => file);
      meta.musicSources = music ? musicSourcesForFiles(musicFiles) : [];
      const attribution = lifeMusicCredit([...new Set(musicFiles)]);
      if (attribution) meta = { ...meta, description: `${meta.description}\n\n${attribution}` };
    }
    if (!longEdl) meta.musicSources = music ? musicSourcesForFiles([music]) : [];
    if (radio?.stockCredit) {
      const creditedDescription = `${meta.description}\n\n${radio.stockCredit}`;
      if (Buffer.byteLength(creditedDescription) <= DESCRIPTION_BYTE_LIMIT) {
        meta.description = creditedDescription;
      }
    }
    const finalMeta = publishedMeta ? withBuildCredits(keepPublishedCopy(meta, publishedMeta), meta) : meta;
    meta = carryTrueLifeMeta({ meta: finalMeta, priorMeta: v.meta });
    const metaFile = path.join(dir, "youtube.txt");
    await writeFile(metaFile, `${meta.title}\n\n${meta.description}\n\nTags: ${meta.tags.join(", ")}\n\n--- SHORT ---\n${meta.shortTitle}\n\n${meta.shortDescription}\n`);

    track.log("video", "Upload file lên kho");
    // Bản có mở đầu vẫn lên kho tên long.mp4 (publish/replace đọc tên này).
    const uploadStart = Date.now();
    const exportFile = await fitForRelease(keptLong, fullSeconds);
    if (!qc || exportFile !== keptLong) {
      const returnNote = v.meta?.qcReturn?.note;
      const context = radio
        ? radioQcContext({ title, returnNote })
        : `Kiểm tra bản xuất đầy đủ của "${title}", gồm cả phần mở đầu và chuyển cảnh vào thân phim.`;
      const finalReview = await reviewFinalExport({
        videoId, file: exportFile, channel: LIFE_STORY_CHANNEL, cues: fullCues, seconds: fullSeconds, context, radio: Boolean(radio),
        policy: await publishPolicy("chuyen-doi"),
      });
      // Joining an intro or re-encoding does not resolve an outstanding body revision.
      const bodyNeedsRepair = qc !== null && qcBlocksFinish(qc.decision);
      qcDecision = bodyNeedsRepair ? "held" : finalReview.decision;
      qcProblems = [...qcProblems, ...qcKeptProblems(finalReview)];
      qc = { ...videoQcFromRevision(finalReview), decision: qcDecision };
    }
    const assetId = await uploadAsset(videoId, releaseId, exportFile, "long.mp4");
    if (!assetId && process.env.GITHUB_ACTIONS) throw new Error("Chưa lưu được bản xuất đã QC lên release.");
    const exportQc = assetId ? bindExportQc({ qc, assetId, timing: { kind: "export" } }) : null;
    const editableSceneEdl = !radio && keptLong === longVideo.out ? longEdl : undefined;

    if (assetId && editableSceneEdl) {
      const source: ManualSource = {
        version: 1, assetId, channel: "chuyen-doi", seconds: long.seconds,
        bodyOffset: 0,
        shots: lifeDirectorShots(longScenes), cues: long.cues, edl: editableSceneEdl,
      };
      if (releaseId && !longVideo.appliedCrewClips?.size) {
        source.bundle = await snapshotLifeInput({
          videoId, releaseId, source, body: keptLong, voice: long.audio, music,
          image: (index) => path.join(dir, `long-img-${index}.jpg`),
          generatedSfx: generatedSfx?.file,
          manifest: {
            version: 1, kind: "chuyen-doi", prompts: longPrompts, hasIntro: false,
            hasBaseMusic: Boolean(music), baseMusicGain: 1, hasGeneratedSfx: Boolean(generatedSfx?.file), manualMusic: false, manualEffects: false,
          },
        }).catch((error: unknown) => {
          console.warn("Không lưu được dữ liệu nguồn chuyện đời:", error);
          return undefined;
        });
      }
      await saveManualSource(videoId, source).catch((error: unknown) => console.warn("Không lưu được timeline của bản xuất chuyện đời:", error));
    }
    if (assetId && radio) {
      const portraitFile = path.basename(radio.portrait);
      const captureSegment = ({ start, end }: typeof longScenes[number], index: number) => {
        const background = radio.backgrounds[index];
        const scene = background.actualScene ?? radio.segments[index].scene;
        const clipId = background.clipId ?? null;

        return { start, end, scene, clipId, portraitFile };
      };
      const segments = longScenes.map(captureSegment);
      meta.radioTimeline = { assetId, segments, media: recordedRadioMedia, narratorVoice: voice };
    }
    if (assetId && !editableSceneEdl) {
      meta.exportCaptions = { assetId, cues: fullCues };
    }
    if (assetId) {
      const sceneBounds = longScenes.map(({ start, end }) => ({ start, end }));
      const storyboardSegments = buildSegments({ cues: fullCues, bounds: sceneBounds });
      const storyboardIndex = await buildStoryboard({ videoId, releaseId, videoFile: exportFile, sourceAssetId: assetId, dir, segments: storyboardSegments });
      if (storyboardIndex) meta.storyboard = storyboardIndex;
    }
    console.log(`⏱ fitForRelease+upload long.mp4 ${secondsSince(uploadStart)}s`);
    const newThumbFiles = approvedThumbs ? [] : [thumb, ...lifeThumbs.map((t) => t.file)];
    for (const f of [metaFile, ...newThumbFiles]) await uploadAsset(videoId, releaseId, f);
    track.finish("video");
    await track.flush();

    // Đã có trên YouTube (render lại sau khi đăng): giữ lịch + trạng thái cũ, YouTube vẫn giữ bản đã upload.
    const onYoutube = Boolean(v.youtubeVideoId);
    if (onYoutube) track.log("video", "Video đã có trên YouTube — YouTube giữ bản cũ, bản mới chỉ để tải về");
    const metadataIssues = onYoutube ? undefined : m.metadataIssues;
    const metadataGate = metadataHold({ decision: qcDecision, issues: metadataIssues, problems: qcProblems });
    qcDecision = metadataGate.decision;
    qcProblems = metadataGate.problems;
    if (metadataIssues?.length) {
      const holdText = metadataGate.problems[0].slice(0, METADATA_HOLD_NOTIFY_CHARS);
      const holdReason = escapeHtml(holdText);
      await notify(`⚠️ <b>Video #${videoId} giữ chờ chủ kênh</b>\n${holdReason}\n👉 ${WEB_URL}/videos/${videoId}`);
    }
    // Lịch cũ đã qua (render lại muộn) thì lấy khung giờ mới.
    const ordered = !onYoutube && claimed.publishAt && claimed.reservedSlot === claimed.publishAt.toISOString();
    const publishAt = (onYoutube || ordered) && claimed.publishAt ? claimed.publishAt : await keepOrNextSlot(claimed.publishAt, s.channel);
    const publish = shouldAutoPublish({ onYoutube, decision: qcDecision, eligible: Boolean(exportQc) && await autoPublishEligible(videoId, exportQc) });
    if (ordered) {
      meta.renderQueuePublishAt = publishAt.toISOString();
      meta.renderPublicationPending = true;
      if (publish && assetId) meta.renderAutoPublishAsset = assetId;
    }
    const radioClipIds = radio?.radioClipIds ?? [];
    // `ready`/`published` và `uploading` ghi cùng lúc để màn flow không ngừng cập nhật trực tiếp giữa hai bước.
    const completedExport = {
      status: finalVideoStatus(qcDecision, onYoutube),
      radioClipIds, meta, durationSec: Math.round(fullSeconds), publishAt, updatedAt: new Date(),
      qc: exportQc,
      error: qcProblems.length ? qcProblems.join("\n").slice(0, 2000) : null,
      ...(publish && !ordered ? { uploadStatus: "uploading" as const, uploadError: null } : {}),
    };
    await db().update(videos).set(completedExport).where(eq(videos.id, videoId));
    if (generatedMeta.metadataIssues?.length) await forgetCached(pendingMetaFile);
    await releaseWebTextAfterRender({ videoId });
    // QC giữ lại (held/reject/approval) đã có cảnh báo riêng từ `runLifeRevision` (`qcHeldOrRejectWarning`) —
    // "Video sẵn sàng" chỉ đúng khi QC cho tự đăng (hoặc không đi đường QC mới).
    if (qcProblems.length === 0) {
      await notify(
        `🎬 <b>Video sẵn sàng</b>\n${escapeHtml(meta.title)}\n` +
          `⏱ ${Math.round(fullSeconds / 60)} phút\n` +
          `📅 Lịch đăng${ordered ? " dự kiến" : ""}: ${publishAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}\n` +
          `👉 ${WEB_URL}/videos/${videoId}`,
      );
    }
    // Lỗi đăng không làm hỏng video đã render (publishToYoutube tự bắt lỗi → failed).
    const upload = assetId ? () => publishToYoutube(videoId, {
      long: exportFile, longAssetId: assetId, thumb, ...(lifeThumbs.length > 1 ? { thumbs: lifeThumbs } : {}),
    }) : undefined;
    if (ordered) {
      await settleRenderPublications(s.channel, upload ? { id: videoId, upload } : undefined)
        .catch(error => console.warn("⚠ Chưa chốt lịch đăng theo hàng đợi:", error));
    } else if (publish && upload) await upload();
    await dropSectionPreviews(videoId);
    if (process.env.GITHUB_ACTIONS) await rm(dir, { recursive: true, force: true });
    await clearWebArtistQueue(videoId);
    console.log(`✔ Xong video #${videoId} (${Math.round(long.seconds / 60)} phút)`);
    recordLocalDuration({ job: "render", model: "ffmpeg" }, renderStartedAt);
  } catch (e) {
    if (e instanceof PublicationStateUnrecorded || e instanceof YoutubeUploadClaimed) {
      await dropSectionPreviews(videoId);
      throw e;
    }

    // Job nào chưa kịp done() (lỗi rơi giữa 2 bước start/finish của chính nó, hoặc ở bước khác trong khi nó
    // còn mở) thì đóng lại bằng fail() ở đây — không để kẹt "running" mãi trong crew_jobs.
    const failedIndices = failedLongImages.get(e);
    const [failedIndex] = failedIndices?.size === 1 ? failedIndices : [];
    for (const [role, job] of openCrewJobs) {
      const output = role === "image-artist" && failedIndex !== undefined ? { sceneImageFailure: { v: 1, shotId: shotIdOf(failedIndex) } } : undefined;
      await job.fail(e, output);
    }
    openCrewJobs.clear();
    const msg = e instanceof Error ? e.message : String(e);
    // Hết quota thì trả về hàng đợi — job 3 tiếng/lần sẽ làm tiếp từ phần đã cache.
    // Lỗi giữa chừng (hết credit/lượt, mạng…) → giữ phần giọng đã trả tiền trên release.
    await saveTts(videoId, ttsRelease, dir).catch(() => {});
    if (e instanceof WebArtistPendingError) {
      await deferForWebArtist({ videoId, dir, pending: e, chapterNumber: c.number, runUrl, track });

      return LIFE_CLAIM_DEFERRED;
    }
    const lifePass = e instanceof LifeScenesPendingError ? lifePassVerdict({ done: e.done, before: lifeRenderStateOf(v.meta) }) : null;
    const voiceFail = e instanceof VoiceUnavailableError ? planVoiceFailure(v.meta?.voiceFailStreak) : null;
    const retryable = (e instanceof QuotaExhaustedError || lifePass || voiceFail?.status === "queued") && !lifePass?.giveUp;
    const status = retryable ? "queued" : "failed";
    const metaPatch = lifePass?.metaPatch ?? voiceFail?.metaPatch;
    await (status === "queued" ? track.pause(msg) : track.fail(msg));
    await db().update(videos).set({ status, error: msg.slice(0, 2000), updatedAt: new Date(), ...(metaPatch ? { meta: metaPatchSql(metaPatch) } : {}) }).where(eq(videos.id, videoId));
    await releaseWebArtistQueueAfterRender(videoId, status);
    const abandonedMetaFile = path.join(dir, PENDING_META_FILE);
    if (!retryable) {
      await forgetCached(abandonedMetaFile);
      await releaseWebTextAfterRender({ videoId });
    }
    if (lifePass) await afterLifePass({ videoId, giveUp: lifePass.giveUp, chapterNumber: c.number, runUrl });
    else if (voiceFail?.notifyOwner) {
      await notify(`🔇 <b>Giọng đọc hỏng ${voiceFail.streak} lượt liên tiếp</b> — video #${videoId}, chương ${c.number}. Dừng chờ, cần xem VieNeu.\n${escapeHtml(msg.slice(0, 300))}\n${runUrl ?? ""}\n👉 ${WEB_URL}/videos/${videoId}`);
    } else if (status === "failed") {
      await notify(`❌ <b>Render lỗi</b> video #${videoId} — chương ${c.number}\n${escapeHtml(msg.slice(0, 300))}\n${runUrl ?? ""}\n👉 ${WEB_URL}/videos/${videoId}`);
    }
    if (voiceFail) throw voiceFailureError(voiceFail, e as Error, `Video #${videoId}`);
    throw lifePass?.giveUp ? new Error(`Video #${videoId} bỏ cuộc sau ${MAX_RENDER_ATTEMPTS} lượt không dựng thêm được cảnh nào`, { cause: e }) : e;
  }
}

/** Hết lượt AI, còn cảnh dựng dở hoặc thiếu giọng là việc chờ lượt sau (mã 0); lỗi khác thoát mã 1 để job Actions hiện đỏ. */
const exitCodeAfterFailure = (e: unknown) => (e instanceof QuotaExhaustedError || e instanceof LifeScenesPendingError || e instanceof VoiceUnavailableError ? 0 : 1);

/** Studio chỉ truyền ID job; runner đọc yêu cầu đã lưu sau khi nhận việc. */
async function runRadioEditorCommand(argument: string) {
  const [command, id] = argument.split(":");
  const jobId = Number(id);
  if (command === "radiosuggest") {
    const { runRadioSuggestion } = await import("./radio-editor-suggestion");
    await runRadioSuggestion(jobId);
    return;
  }

  const { runRadioEditorJob } = await import("./radio-editor-job");
  await runRadioEditorJob(jobId);
}

/** Lệnh cho video đã lên YouTube: đối soát lượt đăng, hoặc đưa chữ và ảnh bìa đang lưu của video trinh thám lên (`detectivemeta:<id>`). */
async function runPublishedVideoCommand(argument: string) {
  if (argument.startsWith("detectivemeta:")) {
    const { refreshDetectivePublication } = await import("./detective-refresh");
    const videoId = Number(argument.split(":")[1]);

    return refreshDetectivePublication(videoId);
  }

  const { reconcileUpload } = await import("./reconcile");
  await reconcileUpload(argument);
}

/** Dispatch story revisions without entering the video rendering path. */
async function runStoryRewriteCommand(arg: string) {
  if (arg.startsWith("ownerrewrite:")) {
    const { runOwnerRewriteCommand } = await import("./owner-rewrite");
    return runOwnerRewriteCommand(arg);
  }

  if (arg.startsWith("lifeelderrewrite:")) {
    const { runLifeElderCommand } = await import("./life-elder-command");
    return runLifeElderCommand(arg);
  }

  const { rewriteLifeStories } = await import("./life-rewrite");
  const sourceIds = arg.slice(12).split(/[+,]/);

  return rewriteLifeStories(sourceIds);
}

// CLI: tsx pipeline/render.ts <videoId>  |  "seo:<videoId>" = chỉ làm lại SEO + cập nhật YouTube (không render)
// |  "compile:<seriesId>" = gộp các chương đã render thành video dài 1–2 giờ  |  "trends" = quét xu hướng YouTube (vidIQ + AI)  |  "requc:<id>[+<id>…]" = chạy lại QC AI bản đã xuất  |  "shorts" = bù Short cho tập thiếu  |  "clips[:N]" = làm N Short cắt cảnh từ chương (mặc định 2).
if (process.argv[1]?.endsWith("render.ts")) {
  const arg = process.argv[2] ?? "";
  setWriteProgressCommand(arg || null);
  const runJob = async () => {
    if (/^radio(?:edit|suggest):\d+$/u.test(arg)) {
      return runRadioEditorCommand(arg);
    }
    if (arg.startsWith("seo:")) return import("./seo-redo").then((x) => x.redoSeo(Number(arg.slice(4))));
    if (/^(?:reconcile|detectivemeta):/u.test(arg)) return runPublishedVideoCommand(arg);
    if (arg.startsWith("setpublish:")) {
      const [, id, iso] = arg.match(/^setpublish:(\d+):(.+)$/) ?? [];
      return import("./schedule").then((x) => x.setPublishAt(Number(id), new Date(iso)));
    }
    if (arg === "rotate") return import("./schedule").then((x) => x.rotateSchedule());
    if (arg === "reschedule") return import("./schedule").then((x) => x.rescheduleToPublishHour());
    if (arg.startsWith("playlist:")) return import("./playlist").then((x) => x.backfillPlaylist(Number(arg.slice(9))));
    if (arg.startsWith("clips")) {
      // clips[:N] = làm ngay N Short cắt cảnh (mặc định 2), bỏ trần theo ngày.
      const n = Number(arg.match(/^clips(?::(\d+))?$/)?.[1] ?? 2);
      return import("./clips").then((x) => x.makeSceneClips({ max: n, ignoreDailyCap: true }));
    }
    if (arg === "kaggle-test") return import("./i2v").then((x) => x.kaggleTest(process.argv[3] ?? "/tmp/i2v-in"));
    // i2v-sweep = dò tham số clip động trong 1 lượt Kaggle rồi in bảng YDIF/SSIM (xem i2v-sweep.ts).
    if (arg === "i2v-sweep") return import("./i2v").then((x) => x.i2vSweep(process.argv[3] ?? "/tmp/i2v-in"));
    // i2v-model <ten> [dir] = tham do 1 model khac tren T4 (VRAM, giay/clip, YDIF/SSIM) truoc khi tich hop.
    if (arg === "i2v-model") return import("./i2v").then((x) => x.i2vModelProbe(process.argv[3] ?? "cogvideox5b", process.argv[4] ?? "/tmp/i2v-in"));
    if (arg === "shorts") return import("./short-backfill").then((x) => x.backfillEpisodeShorts());
    // rerender:<id> = như nút "Render lại" trên Studio: video chưa đăng → xếp hàng lại rồi dựng ngay trong job này.
    const manualEdit = /^rerender:(\d+):(\d+)$/.exec(arg);
    if (manualEdit) {
      return import("./manual-render").then(({ runManualEdlRender }) => runManualEdlRender({
        videoId: Number(manualEdit[1]), jobId: Number(manualEdit[2]),
      }));
    }
    if (arg.startsWith("rerender:")) return rerenderNow(Number(arg.slice(9)));
    // revise:<id> = sau "Trả lại" (returnVideo, Studio §8.4): video đã ở "queued" kèm meta.qcReturn — chạy
    // Dùng bản nguồn đúng asset nếu còn; renderVideo cũng xử lý row được nhặt từ daily.
    // ngữ cảnh QC AI của vòng sửa, xem pipeline/life-revision.ts + pipeline/history-render.ts), KHÔNG phải
    // một đường riêng — đặt tên lệnh riêng để daily/Studio gọi đúng ý "chạy lại có xem ghi chú", dù bên trong
    // dùng lại renderVideo (không resume từ EDL/cache đã lưu — xem task-12-report.md phần giới hạn).
    if (arg.startsWith("revise:")) return renderVideo(Number(arg.slice(7)));
    if (arg.startsWith("redo:")) {
      // redo:<id>[:<ISO lịch>][:full]
      const [, id, rest = ""] = arg.match(/^redo:(\d+)(?::(.+))?$/) ?? [];
      const full = rest.endsWith(":full") || rest === "full";
      const iso = rest.replace(/:?full$/, "");
      return import("./redo-episode").then((x) => x.redoEpisode(Number(id), iso ? new Date(iso) : undefined, full));
    }
    // hold:30,39,40 = tập chưa đạt chuẩn → riêng tư, bỏ lịch, chờ dựng lại (không xoá trên YouTube).
    // repolish:7,8,… = viết lại riêng đoạn mở đầu (luật 40 giây đầu) cho truyện chuyện đời đã viết của các video này.
    if (arg.startsWith("repolish:")) return (async () => {
      const { repolishLifeOpening } = await import("@/lib/story/service");
      await loadSecrets(true);
      for (const id of arg.slice(9).split(",").map(Number)) {
        const [v] = await db().select({ chapterId: videos.chapterId, status: videos.status }).from(videos).where(eq(videos.id, id));
        if (!v) { console.log(`#${id}: không có video`); continue; }
        try {
          const r = await repolishLifeOpening(v.chapterId);
          console.log(`#${id}: ${r.changed ? "đã viết lại mở đầu" : "giữ nguyên"}${r.warning ? ` — ⚠ ${r.warning}` : ""}`);
        } catch (e) {
          console.log(`#${id}: lỗi ${e instanceof Error ? e.message.slice(0, 200) : e}`);
        }
      }
    })();
    // stats:<kênh> = in view/like/bình luận video dài + Short của kênh (chỉ đọc).
    // retitle:66,86,… = chuyện đời: trả tiêu đề về đúng tiêu đề truyện (DB + YouTube).
    if (arg.startsWith("retitle:")) return import("./seo-redo").then(async (x) => { for (const id of arg.slice(8).split(",").map(Number)) await x.retitleLife(id); });
    // ailabel = liệt kê video chưa chắc có nhãn AI; ailabel:apply = gắn nhãn containsSyntheticMedia, giữ nguyên status khác.
    if (arg === "ailabel" || arg === "ailabel:apply") return import("./youtube-ai-label").then((x) => x.main(arg === "ailabel:apply"));
    if (arg.startsWith("stats:")) return import("./yt-stats").then((x) => x.printStats(arg.slice(6)));
    // replace:<id> = thay bản đã hẹn giờ (chưa công chiếu) trên YouTube bằng bản render mới trên release.
    if (arg.startsWith("replace:")) return import("./replace-youtube").then((x) => x.replaceOnYoutube(Number(arg.slice(8))));
    if (arg.startsWith("hold:")) return import("./schedule").then((x) => x.holdEpisodes(arg.slice(5).split(",").map(Number)));
    if (arg.startsWith("promote:")) {
      const [, ep, ids] = arg.split(":");
      return import("./promote").then((x) => x.promoteEpisode(Number(ep), ids.split(",").map(Number)));
    }
    // hethong:<seriesId> = ghi luật "Thần Ấn là hệ thống" vào bible, trả chương chưa có video về dàn ý (xem he-thong.ts).
    if (arg.startsWith("hethong:")) return import("./he-thong").then((x) => x.applySystem(Number(arg.slice(8))));
    // vidiq-stats = lấy ngay số thật từ vidIQ (CTR, lượt xem, % xem) như cron Vercel, bỏ qua hạn 3 ngày.
    if (arg === "vidiq-stats") return import("@/lib/vidiq-stats").then((x) => x.syncVidiqStats(Date.now(), true)).then(console.log);
    if (arg.startsWith("thumbs:")) return import("./rethumb").then((x) => x.rethumb(Number(arg.slice(7))));
    // lifethumbs:<id> = chuyện đời: AI viết lại chữ + 3 prompt ảnh thumbnail từ truyện, vẽ lại, thay thumb-a/b/c + thumbnail.jpg (đã lên YouTube thì đặt luôn).
    if (arg.startsWith("lifethumbs:")) return import("./life-rethumb").then((x) => x.lifeRethumb(parseLifeThumbsArg(arg)));
    if (arg.startsWith("storyboard:")) return storyboardForVideo(parseStoryboardArg(arg));
    if (arg === "lifereference" || arg.startsWith("lifereference:")) return import("./life-reference").then((x) => x.collectLifeReferences(arg));
    if (arg === "trends") return import("./trends").then((x) => Promise.all([x.scanTrends("chuyen-doi"), x.scanTrends("lich-su")]));

    // Lệnh về bộ truyện: newseries:, newlife[:kênh], newhistory[:kênh], historyscript:<id>, historyauto:<id>, pov:, series — xem new-series.ts.
    if (/^(newseries:|newlife(:|$)|newhistory(:|$)|newfootball$|footballauto:|historyscript:|factcheck:|historyvideo:|historyauto:|pov:|series$)/.test(arg)) {
      const command = import("./new-series").then((x) => x.seriesCommand(arg));

      return command;
    }

    // architectdry:<chapterId|latest> = chạy thử thật Story Architect + Script Doctor trên truyện có sẵn, chỉ đọc DB.
    if (arg.startsWith("architectdry:")) return import("./architect-dryrun").then((x) => x.architectDryRun(arg.slice(13)));
    if (arg.startsWith("doctorscore:")) return import("./architect-dryrun").then((x) => x.doctorScore(arg));
    if (arg.startsWith("doctorfix:")) return import("./opening-gate-sweep").then((x) => x.redoLifeDoctorRounds(parseDoctorFixArg(arg)));
    if (arg.startsWith("lifenew:")) return import("./daily").then((x) => x.writeFreshLifeStories(parseLifeNewCount(arg)));

    if (/^(ownerrewrite|lifeelderrewrite|liferewrite):/.test(arg)) return runStoryRewriteCommand(arg);
    // remaster:<id> = chặn đỉnh tiếng bản đã dựng (không dựng lại hình), chạy lại QC — xem remaster.ts.
    // requc:<id>[+<id>…] = chạy lại RIÊNG QC AI trên bản xuất đã có (video chờ duyệt/giữ vì QC AI chết) — xem requc.ts.
    if (arg.startsWith("requc:")) return import("./requc").then((x) => x.requcVideos(arg));
    if (arg.startsWith("remaster:")) return import("./remaster").then((x) => x.remasterVideo(parseRemasterArg(arg)));
    if (arg.startsWith("xianxia")) return import("./xianxia-command").then((x) => x.xianxiaRun(arg));
    if (arg.startsWith("compile:")) return import("./compile").then((x) => x.compileSeries(Number(arg.slice(8))));
    return renderVideo(Number(arg)).finally(() => startNextInChannel(Number(arg)));
  };
  const ready = arg === "lifeelderrewrite:dry-run" ? Promise.resolve() : loadPromptPack();
  ready.then(runJob).then(
    () => exitWhenUsageSettled(0),
    (e) => {
      const rewrite = /^(ownerrewrite|lifeelderrewrite|liferewrite):/.test(arg);
      const publicRewrite = rewrite && process.env.GITHUB_ACTIONS;
      const message = publicRewrite ? "Lượt viết lại gặp lỗi. Kiểm tra hàng chờ và sổ lượt của ngày." : e;
      const exitCode = rewrite ? 1 : exitCodeAfterFailure(e);

      console.error(message);
      void exitWhenUsageSettled(exitCode);
    },
  );
}
