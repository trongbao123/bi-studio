/**
 * Ảnh lưới storyboard của video dài: mỗi đoạn một khung giữa đoạn, ghép thành một ảnh `storyboard.jpg`.
 * Lệnh bù: render.ts "storyboard:<videoId>" cho video đã dựng trước khi có tính năng này. Lỗi ở đây KHÔNG được làm hỏng lượt dựng.
 * @module
 */
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos, type VideoMeta } from "@/db/schema";
import { RadioMediaFile } from "@/lib/radio-editor/enums/RadioMediaFile.enum";
import { loadSecrets } from "@/lib/secrets";
import { STORYBOARD_CELL, STORYBOARD_COLS, STORYBOARD_FILE } from "@/lib/storyboard/constants/storyboard.constant";
import { buildSegments } from "@/lib/storyboard/segments";
import type { StoryboardIndex, StoryboardSegment } from "@/lib/storyboard/storyboard.types";
import { ffmpeg } from "./ffmpeg";
import { downloadReleaseAsset, ensureRelease, uploadAsset } from "./release";

/** Số khung cắt song song; mỗi lần cắt là một lần nhảy tới giây cần lấy nên nhẹ. */
const CUT_CONCURRENCY = 4;
/** Chất lượng JPEG của khung nhỏ (ffmpeg `-q:v`, càng thấp càng nét). */
const FRAME_QUALITY = "4";
/** Thư mục con chứa khung cắt tạm. */
const FRAMES_DIR = "storyboard-frames";
/** Khung tên file khung cắt tạm theo số thứ tự đoạn. */
const FRAME_PATTERN = "sb-%d.jpg";

/** Tiền tố tham số lệnh `storyboard:<id>` (JOB_ARG của render.yml). */
const STORYBOARD_ARG_PREFIX = "storyboard:";

/**
 * Tách mã video từ tham số lệnh `storyboard:<id>`.
 *
 * @param arg - Tham số lệnh nguyên văn.
 * @returns Mã video là số nguyên dương.
 * @throws Khi tham số không đúng dạng `storyboard:<id>`.
 */
export function parseStoryboardArg(arg: string): number {
  const videoId = Number(arg.slice(STORYBOARD_ARG_PREFIX.length));
  const isValidArg = arg.startsWith(STORYBOARD_ARG_PREFIX) && Number.isSafeInteger(videoId) && videoId > 0;
  if (!isValidArg) throw new Error(`Lệnh storyboard sai: "${arg}" (cần storyboard:<id video>).`);

  return videoId;
}

/** Đầu vào của `buildStoryboard`. */
type BuildStoryboardInput = {
  /** Mã video trong bảng `videos`; ảnh lưới và chỉ mục được ghi vào đúng dòng này. */
  videoId: number;
  /** Release GitHub của video; null thì không có chỗ cất ảnh lưới. */
  releaseId: number | null;
  /** File video dài có sẵn trên máy đang chạy. */
  videoFile: string;
  /** Asset `long.mp4` mà `videoFile` là bản sao; ghi chỉ mục chỉ khi asset hiện tại vẫn là nó. */
  sourceAssetId: number;
  /** Các đoạn cần lấy khung. */
  segments: StoryboardSegment[];
  /** Thư mục làm việc tạm. */
  dir: string;
};

/**
 * Xoá thư mục tạm; lỗi xoá chỉ ghi cảnh báo để không che kết quả chính.
 *
 * @param target - Thư mục cần xoá.
 */
async function removeQuietly(target: string): Promise<void> {
  try {
    await rm(target, { recursive: true, force: true });
  } catch (error) {
    console.warn(`⚠ Storyboard: không xoá được thư mục tạm ${target}:`, error);
  }
}

/**
 * Cắt một khung giữa đoạn, co về đúng ô lưới (giữ tỉ lệ, viền đen).
 *
 * @param videoFile - File video dài.
 * @param segment - Đoạn cần lấy khung.
 * @param framesDir - Thư mục chứa khung.
 */
async function cutMiddleFrame(videoFile: string, segment: StoryboardSegment, framesDir: string): Promise<void> {
  const middleSecond = (segment.start + segment.end) / 2;
  const { w, h } = STORYBOARD_CELL;
  const fit = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;
  const frameName = FRAME_PATTERN.replace("%d", String(segment.i));
  const frameFile = path.join(framesDir, frameName);
  await ffmpeg(["-ss", String(middleSecond), "-i", videoFile, "-frames:v", "1", "-vf", fit, "-q:v", FRAME_QUALITY, frameFile]);
}

/**
 * Cắt khung cho mọi đoạn, tối đa `CUT_CONCURRENCY` khung cùng lúc.
 *
 * @param videoFile - File video dài.
 * @param segments - Các đoạn theo thứ tự.
 * @param framesDir - Thư mục chứa khung.
 */
async function cutAllFrames(videoFile: string, segments: StoryboardSegment[], framesDir: string): Promise<void> {
  for (let from = 0; from < segments.length; from += CUT_CONCURRENCY) {
    const batch = segments.slice(from, from + CUT_CONCURRENCY);
    const cuts = batch.map((segment) => cutMiddleFrame(videoFile, segment, framesDir));
    await Promise.all(cuts);
  }
}

/**
 * Ghép các khung đã cắt thành một ảnh lưới `STORYBOARD_COLS` cột; ô thiếu để đen.
 *
 * @param framesDir - Thư mục chứa khung.
 * @param frameCount - Số khung.
 * @param spriteFile - Đường dẫn ảnh lưới đầu ra.
 */
async function tileFrames(framesDir: string, frameCount: number, spriteFile: string): Promise<void> {
  const rows = Math.ceil(frameCount / STORYBOARD_COLS);
  const framePattern = path.join(framesDir, FRAME_PATTERN);
  await ffmpeg(["-start_number", "0", "-i", framePattern, "-vf", `tile=${STORYBOARD_COLS}x${rows}`, "-frames:v", "1", "-q:v", FRAME_QUALITY, spriteFile]);
}

/**
 * Ghi chỉ mục vào meta video, chỉ khi `long.mp4` hiện tại vẫn là bản đã cắt khung.
 *
 * @param videoId - Mã video.
 * @param index - Chỉ mục vừa dựng.
 * @returns `true` khi đã ghi; `false` khi bản dài đã đổi.
 */
async function saveIndexIfSourceUnchanged(videoId: number, index: StoryboardIndex): Promise<boolean> {
  const written = await db().update(videos)
    .set({
      meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || jsonb_build_object('storyboard', ${JSON.stringify(index)}::jsonb)`,
      assets: sql`${videos.assets} || jsonb_build_object(${STORYBOARD_FILE}::text, ${index.spriteAssetId}::bigint)`,
    })
    .where(and(eq(videos.id, videoId), sql`${videos.assets}->>'long.mp4' = ${String(index.sourceAssetId)}`))
    .returning({ id: videos.id });

  return written.length > 0;
}

/**
 * Cắt khung, ghép lưới, upload rồi ghi chỉ mục; ném lỗi khi bước nào hỏng.
 *
 * @param request - Như `buildStoryboard`.
 * @param releaseId - Release đã xác nhận có mặt.
 * @returns Chỉ mục đã ghi; null khi upload không trả asset hoặc bản dài đã đổi.
 */
async function generateStoryboard(request: BuildStoryboardInput, releaseId: number): Promise<StoryboardIndex | null> {
  const { videoId, videoFile, sourceAssetId, segments, framesDir } = { ...request, framesDir: path.join(request.dir, FRAMES_DIR) };
  await mkdir(framesDir, { recursive: true });
  await cutAllFrames(videoFile, segments, framesDir);
  const spriteFile = path.join(framesDir, STORYBOARD_FILE);
  await tileFrames(framesDir, segments.length, spriteFile);
  const spriteAssetId = await uploadAsset(videoId, releaseId, spriteFile, STORYBOARD_FILE);
  if (!spriteAssetId) return null;

  const { w: cellW, h: cellH } = STORYBOARD_CELL;
  const index: StoryboardIndex = { v: 1, sourceAssetId, spriteAssetId, cols: STORYBOARD_COLS, cellW, cellH, segments };
  const saved = await saveIndexIfSourceUnchanged(videoId, index);
  if (!saved) console.warn(`⚠ Storyboard video #${videoId}: bản dài đã đổi trong lúc cắt khung — bỏ chỉ mục.`);

  return saved ? index : null;
}

/**
 * Dựng ảnh lưới storyboard của video dài, upload và ghi chỉ mục vào meta.
 * Không bao giờ ném lỗi: lỗi nào cũng ghi cảnh báo rồi trả null để lượt dựng đi tiếp.
 *
 * @param request - File video, đoạn, asset nguồn và thư mục tạm.
 * @returns Chỉ mục đã ghi; null khi bỏ qua hoặc thất bại.
 */
export async function buildStoryboard(request: BuildStoryboardInput): Promise<StoryboardIndex | null> {
  const { videoId, releaseId, segments, dir } = request;
  const nothingToBuild = !releaseId || segments.length === 0;
  if (nothingToBuild) return null;

  try {
    return await generateStoryboard(request, releaseId);
  } catch (error) {
    console.warn(`⚠ Storyboard video #${videoId} thất bại (bỏ qua, không ảnh hưởng bản dựng):`, error);

    return null;
  } finally {
    await removeQuietly(path.join(dir, FRAMES_DIR));
  }
}

/**
 * Như `buildStoryboard` nhưng tự tạo và dọn thư mục tạm, cho chỗ gọi không có sẵn thư mục làm việc.
 *
 * @param request - Như `buildStoryboard`, không cần `dir`.
 * @returns Chỉ mục đã ghi; null khi bỏ qua hoặc thất bại.
 */
export async function buildStoryboardInTempDir(request: Omit<BuildStoryboardInput, "dir">): Promise<StoryboardIndex | null> {
  try {
    const dir = await mkdtemp(path.join(tmpdir(), "storyboard-"));
    try {
      return await buildStoryboard({ ...request, dir });
    } finally {
      await removeQuietly(dir);
    }
  } catch (error) {
    console.warn(`⚠ Storyboard video #${request.videoId}: không tạo được thư mục tạm:`, error);

    return null;
  }
}

/** Đầu vào của `buildManualStoryboard`. */
type ManualStoryboardInput = Omit<BuildStoryboardInput, "dir" | "segments"> & {
  /** Bản dựng tay của video chuyện đời; video lịch sử chưa có storyboard ở đợt này nên bị bỏ qua. */
  isLifeStory: boolean;
  /** Phụ đề của bản xuất. */
  cues: { start: number; end: number; text: string }[];
  /** Mốc cảnh của bản xuất. */
  bounds: { start: number; end: number }[];
};

/**
 * Storyboard cho bản dựng tay chuyện đời; video lịch sử bỏ qua. Không bao giờ ném lỗi.
 *
 * @param manual - File bản xuất, asset, cue/mốc cảnh và kênh.
 * @returns Chỉ mục đã ghi; null khi bỏ qua hoặc thất bại.
 */
export async function buildManualStoryboard(manual: ManualStoryboardInput): Promise<StoryboardIndex | null> {
  const { isLifeStory, cues, bounds, ...rest } = manual;
  if (!isLifeStory) return null;

  try {
    const segments = buildSegments({ cues, bounds });

    return await buildStoryboardInTempDir({ ...rest, segments });
  } catch (error) {
    console.warn(`⚠ Storyboard video #${manual.videoId}: không chia được đoạn (bỏ qua):`, error);

    return null;
  }
}

/** Dữ liệu video đã lưu mà lệnh bù cần để suy ra đoạn. */
type StoredTimeline = {
  /** Asset `long.mp4` hiện tại. */
  longAssetId: number;
  /** Meta video. */
  meta: VideoMeta | null;
  /** Cảnh video dài đã lưu trong tiến độ. */
  scenes: { start: number; end: number; text: string }[];
};

/**
 * Suy các đoạn từ dữ liệu đã lưu: radio dùng mốc `radioTimeline`, còn lại dùng cảnh video dài.
 * Lời đọc lấy từ `exportCaptions` khi khớp bản dài hiện tại; không có thì dùng chữ của cảnh (hoặc rỗng với radio).
 *
 * @param stored - Dữ liệu đã lưu của video.
 * @returns Các đoạn; mảng rỗng khi không có mốc thời gian nào.
 */
export function segmentsFromStored(stored: StoredTimeline): StoryboardSegment[] {
  const { longAssetId, meta, scenes } = stored;
  const captions = meta?.exportCaptions?.assetId === longAssetId ? meta.exportCaptions.cues : [];
  const radioSegments = meta?.radioTimeline?.assetId === longAssetId ? meta.radioTimeline.segments : [];
  const hasBounds = radioSegments.length > 0 || scenes.length > 0;
  const bounds = (radioSegments.length > 0 ? radioSegments : scenes).map(({ start, end }) => ({ start, end }));
  const hasSceneText = scenes.some(({ text }) => text.length > 0);
  const isRadio = radioSegments.length > 0;
  const fallsBackToScenes = hasSceneText || !isRadio;
  const cues = captions.length > 0 || !fallsBackToScenes ? captions : scenes;

  return hasBounds ? buildSegments({ cues, bounds }) : buildSegments({ cues: captions });
}

/**
 * Lệnh `storyboard:<id>`: tải `long.mp4` hiện tại về, dựng đoạn từ dữ liệu đã lưu rồi sinh ảnh lưới.
 *
 * @param videoId - Mã video cần bù storyboard.
 */
export async function storyboardForVideo(videoId: number): Promise<void> {
  await loadSecrets(true);
  const [video] = await db().select({ assets: videos.assets, meta: videos.meta, progress: videos.progress }).from(videos).where(eq(videos.id, videoId));
  const longAssetId = video?.assets[RadioMediaFile.Long];
  if (!longAssetId) throw new Error(`Video #${videoId} chưa có long.mp4 để dựng storyboard.`);

  const scenes = (video.progress?.scenes?.long ?? []).map(({ start, end, text }) => ({ start, end, text }));
  const segments = segmentsFromStored({ longAssetId, meta: video.meta, scenes });
  if (segments.length === 0) throw new Error(`Video #${videoId} chưa có mốc thời gian nào để chia đoạn.`);

  const hasNarrationText = segments.some((segment) => segment.text);
  if (!hasNarrationText) {
    console.error(`❌ Video #${videoId}: không có lời đọc có mốc giờ nào đã lưu (exportCaptions, cảnh) — không dựng storyboard với toàn ô chữ rỗng.`);
    throw new Error(`Video #${videoId} không có lời đọc có mốc giờ để gắn vào các đoạn storyboard.`);
  }

  const releaseId = await ensureRelease(videoId, false);
  const dir = await mkdtemp(path.join(tmpdir(), "storyboard-cmd-"));
  try {
    const videoFile = path.join(dir, RadioMediaFile.Long);
    await downloadReleaseAsset(longAssetId, videoFile);
    const index = await buildStoryboard({ videoId, releaseId, videoFile, sourceAssetId: longAssetId, segments, dir });
    if (!index) throw new Error(`Storyboard video #${videoId} không tạo được ảnh lưới (xem cảnh báo phía trên).`);

    console.log(`✅ Storyboard video #${videoId}: ${segments.length} đoạn.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
