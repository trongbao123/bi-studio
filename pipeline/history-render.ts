// Ghép video kênh lịch sử: chọn cách dựng cho từng cảnh (lùi cấp khi thiếu dữ liệu), nối lại, trộn tiếng,
// rồi kiểm tra trước khi cho đăng. Thiếu dữ liệu không bao giờ để khung trống — luôn có cảnh thay thế.
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos } from "@/db/schema";
import { QuotaExhaustedError, textProvider } from "@/lib/ai";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { loadSecrets } from "@/lib/secrets";
import { shotIdOf, type Edl } from "@/lib/crew/edl";
import { CrewRecorder, runUrl, type CrewJobCtx } from "./crew";
import { compactDirectorShots, shotKindBreakdown } from "./crew/director-shots";
import { applyCrewMedia, prepareCrewMedia, refineEdlForRetention, shouldPrepareCrewMedia } from "./crew/pre-render";
import { dossierText } from "@/lib/story/dossier";
import { checkpointDirector } from "./director-checkpoint";
import { researchStoryboardTerrain } from "./terrain-research";
import { geocodeAll, type GeoPoint } from "@/lib/story/geocode";
import { HISTORY_TEMPO, historySetting } from "@/lib/story/history";
import { directorRequest, generateStoryboard, scenesToShots, type Shot } from "@/lib/story/storyboard";
import { blackoutProblem, durationDriftProblem, imageLicenseProblems } from "./qc-machine";
import { memoizeAsync, pool } from "./ffmpeg";
import { HistoryScenesPendingError, historySceneBudgetMs, historySceneBudgetStartedAt, outOfBudget, readSceneResult, sceneArtifactPaths, sceneFingerprint, writeSceneResult } from "./history-scene-store";
import { qcBlocksFinish } from "./crew/qc-outcome";
import { assembleHistoryVideo } from "./history-revision";
import { musicPlanFromEdl, runHistoryFilmEditor } from "./history-transitions";
import { approvedTracksByMood } from "./music-tracks";
import { loadNarrators } from "./tts-narrators";
import type { NarratorChoice } from "@/lib/tts/vieneu-voices";
import { narrate, narratorEngines, prefetchNarration, type Narration } from "./render";
import { recordLocalDuration, recordLocalJob } from "@/lib/ai/job-usage";
import { VoiceUnavailableError, narrateUsingEngines } from "./voice-engines-policy";
import { planVoiceFailure, resetVoiceFailStreak, voiceFailureError } from "./voice-fail-streak";
import { metaPatchSql } from "./video-meta";
import { escapeHtml, notify } from "@/lib/notify";
import { withAlignedCues } from "./tts-kaggle";
import { artBreakdown, artCredits, historyArtPrompt, pickArtwork, renderArtScene, type ArtImage } from "./scene-art";
import { renderCardScene } from "./scene-card";
import { styleOverridesFor } from "./scene-grade";
import { renderMapScene } from "./scene-map";
import { kaggleTerrainJob, renderTerrainScene, stopAfterFailure, terrainEngines, threeTerrainJob, validateTerrainPlan, type TerrainEngine } from "./scene-terrain";
import { ensureSprite, spriteDataUri } from "./sprites";
import { Tracker } from "./progress";
import { pickSceneRenderer, type SceneRenderers } from "./history-scene";
import { artCacheKey, lockStillArtGroups, memoByKey, uniqueArtCount, uniqueArtImages, type ArtCacheJob } from "./history-art-cache";
import { readArtCache, writeArtCache } from "./history-art-sidecar";

// Chọn cách dựng một cảnh (tự lùi cấp khi thiếu dữ liệu) chuyển sang `./history-scene` (vượt ngưỡng 400 dòng
// khi thêm vòng sửa QC Task 11) — re-export lại để giữ nguyên đường import cũ (`from "./history-render"`).
export { cardShotFor, pickSceneRenderer, type RenderedScene, type SceneJob, type SceneRenderers } from "./history-scene";
// `HistoryScenesPendingError` sống ở `history-scene-store.ts` (cùng chỗ với ngân sách thời gian) — re-export để
// giữ nguyên đường import cũ (`from "./history-render"`) cho `history-script.ts`.
export { HistoryScenesPendingError } from "./history-scene-store";

/** Giọng đọc + tên bộ máy đã đọc (vai voice ghi `model` vào crew_jobs). */
export type NarrationWithEngine = Narration & { engine: string };

/**
 * Đọc kịch bản lịch sử bằng VieNeu giọng Thanh Bình (miễn phí, local); hết bộ máy thì `VoiceUnavailableError`, KHÔNG rơi giọng cloud.
 * Luôn THỬ căn mốc WhisperX cho VieNeu (`withAlignedCues` tự đọc `dir/align.json`, tự bỏ qua nếu thiếu/lệch
 * vân tay) — KHÔNG gác bằng `alignmentDownloaded` của lượt NÀY (C2 review round 2): lượt resume mọi đoạn TTS
 * đã cache (`startKaggleTts` trả skip) → `alignmentDownloaded` sai thành false dù `align.json` của lượt TRƯỚC
 * vẫn còn nguyên trong `.render` → cues quay về mốc silencedetect → lệch vân tay cảnh 100% → mất cả cache dựng.
 */
export async function narrateHistory(content: string, dir: string, narrators: NarratorChoice): Promise<NarrationWithEngine> {
  const { engine, result } = await narrateUsingEngines({
    engines: narratorEngines({ life: false, history: true, voice: "", narrators }),
    onSkipped: (skipped, error) => console.warn(`  ⚠ ${skipped.name} không dùng được (${error.message}) — thử bộ máy kế tiếp`),
    attempt: (candidate) => recordLocalJob({ job: "voice", model: candidate.name }, async () => {
      const voice = `${candidate.prefix}${candidate.narrator}`;
      const narration = await narrate(content, dir, voice, undefined, CUE_CHARS, HISTORY_TEMPO);
      if (candidate.name !== "VieNeu") return narration;
      return withAlignedCues({ narration, dir, voice, text: content, tempo: HISTORY_TEMPO });
    }),
  });
  console.log(`  Giọng ${engine.name} ${engine.narrator}`);
  return { ...result, engine: `${engine.name} ${engine.narrator}` };
}

export type QcInput = {
  /** Độ dài giọng đọc (giây) và độ dài video đo được. */
  seconds: number;
  measured: number;
  /** Log của ffmpeg blackdetect. */
  blackLog: string;
  shots: Shot[];
  images: ArtImage[];
};

/** Soát video trước khi đăng; trả danh sách lỗi (rỗng = đạt). Còn lỗi thì giữ video lại, không đăng. Dùng lại các hàm thuần của `machineQc` (§8.1) để lỗi thời lượng/khung đen/giấy phép ảnh ra đúng như trước khi gộp QC máy. */
export async function historyQc({ seconds, measured, blackLog, shots, images }: QcInput): Promise<string[]> {
  const problems: string[] = [];
  const lengthProblem = durationDriftProblem(measured, seconds);
  if (lengthProblem) problems.push(lengthProblem.note);
  const blackProblem = blackoutProblem(blackLog);
  if (blackProblem) problems.push(blackProblem.note);
  problems.push(...imageLicenseProblems(images).map((problem) => problem.note));
  if (!shots.length) problems.push("Không có cảnh nào");
  return problems;
}

const VIDEO_W = 1920;
const VIDEO_H = 1080;
/**
 * Chữ mỗi mốc phụ đề. Đo trên video #10094: 66–70 chữ ở cỡ 68 chiếm ~85% bề ngang và bị ngắt giữa ý ("…Tôn Sĩ Nghị đang").
 * 48 chữ ≈ 60% bề ngang, câu dài được chia cân ở dấu phẩy (xem `splitLong` ở text.ts).
 */
const CUE_CHARS = 48;
const PROGRESS_EVERY = 10;
/** Runner GitHub có 4 nhân — dựng 3 cảnh cùng lúc, chừa một nhân cho ffmpeg ghép và hệ thống. */
const SCENE_PARALLEL_DEFAULT = 3;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const SCENE_PARALLEL = Math.max(1, Number(process.env.SCENE_PARALLEL ?? SCENE_PARALLEL_DEFAULT));
const ART_SEED = 11;

/** `dir` là thư mục GỐC của video (không phải của một cảnh) — chỗ để thứ dùng chung như sprite lính giấy. */
export type RendererSetup = {
  videoId: number;
  era: string;
  side: string;
  /** Bối cảnh đề tài (metadata: tiêu đề, dàn ý, mở đầu hồ sơ) — ép AI vẽ đúng thời đại/văn hoá. */
  setting: string;
  topicTerms: string[];
  dir: string;
  log: (text: string) => void;
};

/** Bộ dựng cảnh thật (gọi ffmpeg, Kaggle, Commons, Codex). `recorder`/`ctx`: ghi vai character (lính giấy) vào crew_jobs — vẽ một lần cho cả video. */
export function realRenderers(setup: RendererSetup, recorder: CrewRecorder, ctx: CrewJobCtx): SceneRenderers {
  const imageLessons = memoizeAsync(() => lessonsFor({ role: "image-artist", channel: "lich-su" }));
  // Chuỗi cảnh 3D: three.js → (TERRAIN_KAGGLE_FALLBACK=1) Kaggle → trả lỗi cảnh địa hình. Mỗi engine có cầu dao riêng khi worker lỗi.
  const threeRun = {
    engine: "three" as const,
    renderThree: stopAfterFailure(threeTerrainJob({ log: setup.log }), (reason) => setup.log(`Tắt cảnh 3D three.js cho cả video sau lần hỏng đầu tiên (${reason}) — thử engine địa hình kế tiếp nếu đã cấu hình`), "three.js"),
  };
  const kaggleRun = {
    engine: "kaggle" as const,
    runOnKaggle: stopAfterFailure(kaggleTerrainJob({ videoId: setup.videoId, log: setup.log }), (reason) =>
      setup.log(`Tắt cảnh 3D cho cả video sau lần Kaggle hỏng đầu tiên (${reason})`),
    ),
  };
  const terrainRuns: Record<TerrainEngine, typeof threeRun | typeof kaggleRun> = { three: threeRun, kaggle: kaggleRun };
  const terrain: SceneRenderers["terrain"] = async (o) => {
    for (const engine of terrainEngines()) if (await renderTerrainScene({ ...o, ...terrainRuns[engine] })) return true;
    return false;
  };
  // Lính giấy vẽ MỘT lần cho cả video, để ở thư mục gốc: trước đây mỗi cảnh một thư mục riêng nên cảnh nào
  // cũng trượt cache và gọi AI vẽ lại (Codex vài phút/ảnh) — hàng trăm cảnh bản đồ là hàng giờ đốt không công.
  const infantrySprite = memoizeAsync(async () => {
    const job = await recorder.start("character", ctx);
    try {
      const uri = await ensureSprite({ kind: "infantry", side: setup.side, era: setup.era, dir: setup.dir }).then(spriteDataUri);
      await job.done({ summary: `Vẽ lính giấy: ${setup.side}` });
      return uri;
    } catch (e) {
      setup.log(`Không vẽ được lính giấy: ${e instanceof Error ? e.message : e}`);
      await job.fail(e);
      return undefined;
    }
  });
  // Tranh tìm/vẽ MỘT lần cho mỗi NỘI DUNG tranh (artQuery+artPrompt), ở `<dir video>/art/<khoá>/` — không còn
  // mỗi cảnh một thư mục riêng (`dir` của cảnh, tham số dưới KHÔNG dùng nữa). Trước đây cảnh nào cũng tìm/vẽ
  // ảnh RIÊNG dù hàng chục cảnh liên tiếp tả cùng một nhân vật/bối cảnh → ~333 ảnh AI/video, đốt token kinh
  // khủng; chủ kênh chốt 6/12/2026 "ít ảnh, ảnh đẹp" (HISTORY-FEWER-IMAGES AC-1). `memoByKey` cho hai cảnh cùng
  // khoá chạy song song trong `pool` (history-render.ts) chờ chung một lần gọi; lỗi thì xoá khoá để cảnh khác
  // hoặc lượt dựng kế tiếp thử lại thật. `readArtCache`/`writeArtCache` (review vòng 1, C3): `memoByKey` chỉ
  // nhớ trong MỘT process — lượt multipass khác process phải đọc lại sidecar trên đĩa trước khi tìm/vẽ, kẻo
  // vẽ/tìm ảnh MỚI đè lên file cũ mà cảnh đã dựng ở lượt trước (cùng khoá) đang dùng. Review vòng 2: findArt
  // dùng sidecar "found", drawArt dùng sidecar "drawn" — TÁCH RIÊNG, không dùng chung một sidecar: nếu dùng
  // chung, lúc Commons lỗi tạm thời (findArt ném, không ghi) rồi AI vẽ thay (drawArt ghi), lần `findArt` SAU
  // cùng khoá sẽ đọc TRÚNG ảnh AI đó và trả về NHƯ THỂ Commons tìm được (không ném nữa) → mất cờ
  // `transientFailure`, cảnh bị cất vĩnh viễn với ảnh AI, Commons không bao giờ được thử lại (phá hợp đồng
  // HISTORY-MULTIPASS round 3).
  const artDirFor = (key: string) => path.join(setup.dir, "art", key);
  const findArtCached = memoByKey(async ({ key, shot }: ArtCacheJob) => {
    const dir = artDirFor(key);
    await mkdir(dir, { recursive: true });
    const cached = await readArtCache(dir, "found");
    if (cached) return cached;
    const images = await pickArtwork({ query: shot.artQuery ?? "", topicTerms: setup.topicTerms, dir, want: 1 });
    await writeArtCache(dir, "found", images);
    return images;
  });
  const drawArtCached = memoByKey(async ({ key, shot }: ArtCacheJob) => {
    const dir = artDirFor(key);
    await mkdir(dir, { recursive: true });
    const cached = await readArtCache(dir, "drawn");
    if (cached?.[0]) return cached[0];
    const { drawImage } = await import("./images");
    const file = path.join(dir, "art-ai.jpg");
    const prompt = historyArtPrompt({ subject: shot.artPrompt ?? shot.artQuery ?? "", setting: setup.setting, narration: shot.narration });
    // Kênh lịch sử vẽ bằng Grok trước (tranh khắc sepia đúng chất kênh, chủ kênh chọn 1/12/2026), GPT làm dự phòng.
    const model = await drawImage(withCrewLessons({ text: prompt, lessons: await imageLessons() }), file, { width: VIDEO_W, height: VIDEO_H, seed: ART_SEED, prefer: "grok" });
    const image: ArtImage = { file, title: "Minh họa", url: "", license: "", artist: "", synthetic: true, model };
    await writeArtCache(dir, "drawn", [image]);
    return image;
  });
  return {
    terrain,
    map: async ({ shot, places, dir, out, camera, grade }) => {
      const infantry = await infantrySprite();
      await renderMapScene({ shot, places, sprites: infantry ? { infantry } : {}, dir, out, camera, grade });
    },
    card: ({ shot, out, camera, grade }) => renderCardScene({ shot, out, camera, grade }),
    art: ({ shot, art, out, camera, grade }) => renderArtScene({ shot, art, out, camera, grade }),
    findArt: ({ shot }) => findArtCached({ key: artCacheKey(shot), shot }),
    drawArt: ({ shot }) => drawArtCached({ key: artCacheKey(shot), shot }),
  };
}

/** Video QC `held`/`reject` (§8.4 — xem `qcBlocksFinish`) — giữ lại, KHÔNG hoàn tất meta/thumbnail/đăng. */
export class HistoryQcError extends Error {
  constructor(readonly problems: string[]) {
    super(`Video chưa đạt kiểm tra:\n- ${problems.join("\n- ")}`);
  }
}

type StoryboardInputs = Pick<HistoryBuild, "videoId" | "chapter" | "returnNote" | "track"> & {
  setting: string;
  renderersOverride?: SceneRenderers;
};

async function prepareStoryboard({ videoId, chapter, setting, returnNote, renderersOverride, track }: StoryboardInputs) {
  const dossier = dossierText(chapter.dossier);
  const request = await directorRequest(chapter.content, dossier, setting, returnNote);
  const generate = async () => {
    const provider = textProvider();
    return { scenes: await generateStoryboard(provider, request), model: provider.lastModel };
  };
  return renderersOverride ? generate() : checkpointDirector({
    videoId, inputs: [request.system, request.prompt], generate, log: message => track.log("agent", message),
  });
}

/**
 * Dựng trọn video lịch sử cho `videoId`: giọng đọc → Claude đạo diễn → dựng từng cảnh (tự lùi cấp) →
 * mở đầu trailer → nối, đốt phụ đề, trộn tiếng → soát QC → cất vào release. QC `held`/`reject` (chưa đạt
 * thật) vẫn cất file lại nhưng ném `HistoryQcError` (không hoàn tất meta/thumbnail/đăng). QC `approval`
 * (ĐÃ đạt, chỉ chờ chủ kênh bấm duyệt vì chính sách hybrid/approve — review round 1 #2: KHÔNG phải lỗi)
 * trả về bình thường như `publish`, để bên gọi (`historyAutoStep`) chạy `finishHistoryVideo` đầy đủ —
 * `autoPublishEligible` (đọc `videos.qc.decision`) tự chặn KHÔNG tự đăng, không cần chặn ở đây.
 * `images`/`musicFiles`: để bên gọi ghi công và chọn ảnh thumbnail — không phải vẽ lại hay tính lại gì ở đây.
 */
export async function renderHistoryVideo(videoId: number): Promise<{ file: string; credits: string; seconds: number; images: ArtImage[]; musicFiles: string[] }> {
  await loadSecrets(true);
  const chapter = await loadHistoryChapter(videoId);
  if (!chapter?.content) throw new Error(`Video #${videoId} chưa có kịch bản`);
  if (!chapter.dossier) throw new Error(`Chương #${chapter.id} chưa gom hồ sơ tư liệu`);
  const dir = path.resolve(".render", `history-${videoId}`);
  await mkdir(dir, { recursive: true });
  // Ghi chú được giữ tới khi kết quả QC và file đã được lưu cho cùng lượt dựng.
  const [before] = await db().select({ meta: videos.meta }).from(videos).where(eq(videos.id, videoId));
  const returnNote = before?.meta?.qcReturn?.note;
  // Đánh dấu đang dựng ngay từ đầu: không có dòng này thì màn Studio treo ở "Chờ render" suốt mấy tiếng.
  const renderAttempt = randomUUID();
  await db().update(videos).set({ meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || jsonb_build_object('historyRenderAttempt', ${renderAttempt}::text)`, status: "rendering", error: null, runUrl: runUrl() ?? null, progress: { steps: {} }, updatedAt: new Date() }).where(eq(videos.id, videoId));
  // Tracker mới (không nối tiến độ cũ): nếu không, Studio giữ mãi dòng tiến độ của lần chạy trước của video này.
  const track = new Tracker(videoId, undefined, renderAttempt);
  try {
    return await buildHistoryVideo({ videoId, chapter: { ...chapter, content: chapter.content, dossier: chapter.dossier }, dir, track, returnNote });
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    // Hết ngân sách dựng cảnh (`HistoryScenesPendingError`) hoặc hết lượt AI free giữa chừng (`QuotaExhaustedError`
    // khác) → video về lại `queued`, KHÔNG `failed`. `historyAuto` (history-script.ts) bắt lại lỗi này: hết ngân
    // sách thì tự đẩy lượt kế NGAY qua `dispatchHistoryAuto` (I1 review), hết lượt AI thì chờ daily dispatch —
    // cả hai đều khôi phục `.render` từ cache rồi dựng tiếp từ cảnh còn thiếu, không mất cảnh đã dựng.
    // Thiếu giọng VieNeu: chờ lượt sau tối đa MAX_VOICE_FAIL_STREAK lượt liên tiếp, quá thì `failed` + báo Telegram.
    const voiceFail = e instanceof VoiceUnavailableError ? planVoiceFailure(before?.meta?.voiceFailStreak) : null;
    const requeue = e instanceof QuotaExhaustedError || voiceFail?.status === "queued";
    await (requeue ? track.pause(reason) : track.fail(reason));
    if (!(e instanceof HistoryQcError)) {
      await db().update(videos).set({ status: requeue ? "queued" : "failed", error: reason, updatedAt: new Date(), ...(voiceFail ? { meta: metaPatchSql(voiceFail.metaPatch) } : {}) })
        .where(and(eq(videos.id, videoId), eq(videos.status, "rendering"), sql`${videos.meta}->>'historyRenderAttempt' = ${renderAttempt}`));
    }
    if (voiceFail?.notifyOwner) await notify(`🔇 <b>Giọng đọc hỏng ${voiceFail.streak} lượt liên tiếp</b> — video lịch sử #${videoId}. Dừng chờ, cần xem VieNeu.\n${escapeHtml(reason.slice(0, 300))}`);
    throw voiceFail ? voiceFailureError(voiceFail, e as Error, `Video lịch sử #${videoId}`) : e;
  }
}

type ChapterRow = NonNullable<Awaited<ReturnType<typeof loadHistoryChapter>>>;
/** Chương đã qua kiểm tra đầu vào: có kịch bản và hồ sơ tư liệu. */
type HistoryChapter = ChapterRow & { content: string; dossier: NonNullable<ChapterRow["dossier"]> };

async function loadHistoryChapter(videoId: number) {
  const [row] = await db()
    .select({ chapter: chapters })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(videos.id, videoId));
  return row?.chapter;
}

/**
 * Các bước dựng thật của renderHistoryVideo; mỗi bước báo vào `track` để Studio hiện đúng đang ở đâu — SONG SONG
 * ghi "ai làm gì, tới đâu" vào `crew_jobs` (spec §6), không đổi hành vi dựng cũ. `recorder`/`renderers` tiêm được
 * để test chạy không cần DB/ffmpeg/Commons/Codex thật (giữ nguyên hành vi mặc định khi không truyền).
 */
export type HistoryBuild = { videoId: number; chapter: HistoryChapter; dir: string; track: Tracker; recorder?: CrewRecorder; renderers?: SceneRenderers; returnNote?: string };

/** Đầu vào của `renderAllScenes`: kế hoạch cảnh + nơi dựng + ghi crew_jobs (archivist/image-artist) + báo Tracker. */
type RenderScenesInput = { shots: Shot[]; places: Map<string, GeoPoint>; transientPlaces: ReadonlySet<string>; renderers: SceneRenderers; dir: string; track: Tracker; log: (text: string) => void; recorder: CrewRecorder; ctx: CrewJobCtx; edl: Edl; baseline: Edl };

/**
 * Dựng từng cảnh song song (pool), ghi vai archivist (ảnh Commons tìm được) và image-artist (ảnh AI vẽ, đếm
 * theo model) vào crew_jobs — tách khỏi `buildHistoryVideo` cho hàm chính khỏi vượt ngưỡng độ dài. Máy quay/
 * tông màu mỗi cảnh lấy từ `styleOverridesFor(edl, baseline, shots)` — thẻ/bản đồ chỉ nhận camera/grade khi
 * Film Editor THỰC SỰ đổi khác `baseline` (`defaultEdl`); tranh luôn nhận (hành vi tranh không đổi từ trước Task 6).
 * Cảnh đã dựng ở lượt trước (mp4 + `scene.json` đọc được, vân tay shot khớp — `readSceneResult`, C2) được dùng
 * lại, KHÔNG gọi renderer (AC-2/AC-3 §1 design brief). Cảnh lùi cấp vì AI/mạng hỏng TẠM THỜI (`transientFailure`
 * — C1) KHÔNG được cất, để lượt sau thử lại thật, không đóng băng mãi ở thẻ chữ. Cảnh chưa dựng mà đã quá
 * `historySceneBudgetMs()` (§5, đo từ lúc tiến trình bắt đầu — I4) thì bỏ qua (không dựng), để `pool` chạy hết
 * danh sách nhanh rồi hàm này tự ném `HistoryScenesPendingError` cho lượt kế tiếp (AC-1).
 */
async function renderAllScenes({ shots, places, transientPlaces, renderers, dir, track, log, recorder, ctx, edl, baseline }: RenderScenesInput): Promise<{ sceneFiles: string[]; images: ArtImage[]; artByScene: (ArtImage | undefined)[] }> {
  // Dựng nhiều cảnh cùng lúc: mỗi cảnh chỉ ăn một nhân CPU (Resvg + ffmpeg), chạy tuần tự thì 3 nhân còn lại
  // của runner ngồi không. pool() trả kết quả ĐÚNG thứ tự đầu vào nên thứ tự cảnh không đổi.
  const styles = styleOverridesFor(edl, baseline, shots);
  let done = 0;
  // Cảnh MỚI dựng trong lượt NÀY và ĐÃ CẤT (`writeSceneResult`) — khác `done` (gồm cả cảnh lấy từ cache) và
  // khác số cảnh renderer chạy xong (có thể toàn `transientFailure`, không cất). I1 review round 2 + round 3:
  // lượt dựng 0 cảnh mới ĐÃ CẤT (vd hết ngân sách ngay từ đầu, hoặc Grok/Commons sập khiến mọi cảnh mới đều
  // transient) không được tự đẩy lượt kế, kẻo lặp vô hạn job 4-5 giờ mà không bao giờ tiến.
  let persistedThisPass = 0;
  // ⏱ theo loại cảnh THẬT (sau khi lùi cấp): tổng giây và số cảnh — để biết lần sau nên tối ưu loại nào.
  const spent = new Map<string, { seconds: number; count: number }>();
  const scenesStarted = performance.now();
  const budget = { startedAt: historySceneBudgetStartedAt(), budgetMs: historySceneBudgetMs() };
  const archivistJob = await recorder.start("archivist", ctx);
  const imageArtistJob = await recorder.start("image-artist", ctx);
  let built: ({ out: string; images: ArtImage[] } | undefined)[];
  try {
    built = await pool(shots, SCENE_PARALLEL, async (shot, i) => {
      const paths = sceneArtifactPaths(dir, i);
      const sceneDir = path.dirname(paths.mp4);
      const fingerprint = sceneFingerprint(shot);
      await mkdir(sceneDir, { recursive: true });
      const cached = await readSceneResult(paths, fingerprint);
      if (cached) {
        done++;
        track.tick("images", "long");
        if (done % PROGRESS_EVERY === 0 || done === shots.length) log(`Dựng cảnh ${done}/${shots.length} (dùng lại lượt trước)`);
        return { out: paths.mp4, images: cached.images };
      }
      if (outOfBudget(budget)) return undefined;
      const sceneStarted = performance.now();
      const used = await pickSceneRenderer({ shot, places, transientPlaces, dir: sceneDir, out: paths.mp4, renderers, style: styles[i] });
      if (!used.transientFailure) {
        await writeSceneResult(paths, fingerprint, used);
        persistedThisPass++;
      }
      const kindSpent = spent.get(used.kind) ?? { seconds: 0, count: 0 };
      spent.set(used.kind, { seconds: kindSpent.seconds + (performance.now() - sceneStarted) / MS_PER_SECOND, count: kindSpent.count + 1 });
      // Khung PNG chỉ để ghép ra mp4 của cảnh (~103 KB/khung, ~13 MB mỗi cảnh 5 giây) — giữ lại cả 456 cảnh
      // là ~6 GB đĩa runner, đủ để job chết vì hết chỗ ở khúc cuối.
      await rm(path.join(sceneDir, "frames"), { recursive: true, force: true });
      done++;
      track.tick("images", "long");
      if (done % PROGRESS_EVERY === 0 || done === shots.length) log(`Dựng cảnh ${done}/${shots.length}`);
      return { out: paths.mp4, images: used.images };
    });
  } catch (e) {
    await archivistJob.fail(e);
    await imageArtistJob.fail(e);
    throw e;
  }
  const finished = built.filter((scene): scene is { out: string; images: ArtImage[] } => scene !== undefined);
  const sceneFiles = finished.map((b) => b.out);
  const images = finished.flatMap((b) => b.images);
  const byKind = [...spent].map(([kind, k]) => `${kind} ${k.count} cảnh ${(k.seconds / k.count).toFixed(1)}s/cảnh`).join(" · ");
  // "tranh duy nhất" (AC-4 HISTORY-FEWER-IMAGES): nhiều cảnh tranh dùng CHUNG một file (cùng khoá nội dung,
  // xem `history-art-cache.ts`) chỉ tính 1 — số này mới đúng là số ảnh AI/Commons thật sự tốn công tìm/vẽ.
  log(`⏱ Dựng ${finished.length}/${shots.length} cảnh: ${((performance.now() - scenesStarted) / MS_PER_MINUTE).toFixed(1)} phút${byKind ? ` — ${byKind}` : ""} · tranh duy nhất: ${uniqueArtCount(images)}`);
  // Review vòng 1 minor-a: artBreakdown trước đây đếm theo CẢNH — nhiều cảnh dùng chung một file (cùng khoá,
  // AC-1) sẽ thổi phồng "Vẽ N tranh" so với số lần thật sự tốn công tìm/vẽ.
  const artStats = artBreakdown(uniqueArtImages(images));
  const commonsSummary = `${artStats.commonsCount} tranh Commons`;
  const aiSummary = `Vẽ ${artStats.aiCount} tranh (${artStats.aiByModel.map(([m, n]) => `${m} ${n}`).join(", ")}), ${artStats.commonsCount} tranh Commons`;
  // Hết ngân sách giữa chừng (AC-1): KHÔNG phải lỗi — đã cất đủ cảnh đã dựng xong (readSceneResult lượt sau đọc
  // lại), chỉ cần dừng sạch ở đây trước khi ghép/phụ đề/QC, để `renderHistoryVideo` đưa video về lại `queued`.
  // Vai archivist/image-artist "returned" (chưa xong, chờ lượt sau) — KHÔNG "done" như đã hoàn tất hẳn.
  if (finished.length < shots.length) {
    const remaining = shots.length - finished.length;
    await archivistJob.returned(`${commonsSummary} (còn ${remaining} cảnh chưa dựng)`);
    await imageArtistJob.returned(`${aiSummary} (còn ${remaining} cảnh chưa dựng)`);
    throw new HistoryScenesPendingError(finished.length, shots.length, persistedThisPass);
  }
  await archivistJob.done({ summary: commonsSummary });
  await imageArtistJob.done({ summary: aiSummary, model: artStats.aiByModel[0]?.[0] });
  return { sceneFiles, images, artByScene: finished.map((scene) => scene.images[0]) };
}

type PlanShotsInput = {
  directing: ReturnType<typeof prepareStoryboard>;
  narration: NarrationWithEngine;
  renderersOverride?: SceneRenderers;
  directorJob: Awaited<ReturnType<CrewRecorder["start"]>>;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  track: Tracker;
  log: (text: string) => void;
};

/**
 * Chờ đạo diễn chia cảnh (`directing`, chạy song song với giọng đọc từ đầu `buildHistoryVideo`), tra toạ độ địa
 * danh, rồi nghiên cứu/thẩm định khả năng dựng cảnh 3D — tách khỏi `buildHistoryVideo` (vượt ngưỡng 80 dòng khi
 * thêm `transientPlaces` §C1 review round 2) vì đây là MỘT bước rõ ràng: "có kế hoạch cảnh + toạ độ đã tra".
 */
async function planHistoryScenes({ directing, narration, renderersOverride, directorJob, recorder, ctx, track, log }: PlanShotsInput) {
  let directorModel: string | undefined;
  let shots: Shot[];
  let places: Map<string, GeoPoint>;
  let transientPlaces: ReadonlySet<string>;
  try {
    const plan = await directing;
    directorModel = plan.model;
    shots = scenesToShots(plan.scenes, narration.cues, narration.seconds);
    const geo = await geocodeAll(shots.flatMap(s => [...(s.places ?? []), ...(s.route ?? []), ...(s.battles ?? [])]));
    places = geo.found;
    transientPlaces = geo.transientFailures;
    if (!renderersOverride) {
      shots = await researchStoryboardTerrain({ shots, places, recorder, ctx, log: message => { track.log("agent", message); log(message); } });
      validateTerrainPlan({ shots, places, engines: terrainEngines() });
    }
  } catch (e) {
    await directorJob.fail(e);
    throw e;
  }
  // Ghi kèm giây bắt đầu/kết thúc mỗi cảnh (nén dạng cột, xem `pipeline/crew/director-shots.ts`) — Analyst (spec
  // §9) đọc lại lượt `director` này để map điểm rơi giữ chân về shot/lời kể SAU KHI render xong (EDL của
  // film-editor không còn mang theo nữa — review round 2: cộng gộp vào `output` của film-editor làm vượt
  // `capOutput`, video dài 1000+ shot mất luôn cả EDL).
  await directorJob.done({ summary: `Chia ${shots.length} cảnh: ${shotKindBreakdown(shots)}`, model: directorModel, output: compactDirectorShots(shots, narration.cues) });
  if (ctx.runUrl && directorJob.recordedId != null) {
    track.set({ sceneMatrix: { runUrl: ctx.runUrl, directorJobId: directorJob.recordedId } });
  }
  log(`Đạo diễn ${shots.length} cảnh`);
  track.log("agent", `Đạo diễn ${shots.length} cảnh`);
  track.finish("agent");
  return { shots, places, transientPlaces };
}

/**
 * Dựng trọn video lịch sử theo đúng các bước cũ của `renderHistoryVideo` (giọng đọc → đạo diễn chia cảnh → dựng
 * cảnh → ghép hậu kỳ → QC → cất release), SONG SONG ghi "ai làm gì, tới đâu" vào `crew_jobs` (spec §6) cho từng
 * vai đang có (voice/director/archivist/image-artist/post-supervisor) — không đổi hành vi dựng. `recorder`/
 * `renderers` tiêm được để test chạy không cần DB/ffmpeg/Commons/Codex thật.
 */
// clean-scan-allow: tên `buildHistoryVideo` đã có ở pipeline/history-script.ts (hàm CLI gọi renderVideo) nhưng là lớp khác
// — đây là bước dựng nội bộ của renderHistoryVideo (hàm này), có từ trước lúc chưa export; chỉ export để test tiêm renderers/recorder giả.
export async function buildHistoryVideo({ videoId, chapter, dir, track, recorder = new CrewRecorder(), renderers: renderersOverride, returnNote }: HistoryBuild) {
  const log = (text: string) => console.log(`  ${text}`);
  const buildStartedAt = Date.now();
  const ctx: CrewJobCtx = { videoId, chapterId: chapter.id, seriesId: chapter.seriesId, runUrl: runUrl() };
  track.start("tts");

  const narrators = await loadNarrators(chapter.seriesId);
  // TTS_HOST=kaggle: giọng đọc trên Kaggle chạy song song với đạo diễn cảnh (LLM, chỉ cần kịch bản — không cần giọng).
  const kaggleTts = prefetchNarration({ engines: narratorEngines({ life: false, history: true, voice: "", narrators }), text: chapter.content, dir });
  const setting = historySetting({ title: chapter.title, outline: chapter.outline, dossierLead: chapter.dossier.sources[0]?.text });
  const directorJob = await recorder.start("director", ctx);
  const directing = prepareStoryboard({ videoId, chapter, setting, returnNote, renderersOverride, track });
  directing.catch(() => {}); // lỗi sẽ ném ở `await directing` bên dưới; chặn cảnh báo "unhandled" nếu giọng đọc ném trước
  await kaggleTts?.join();
  const voiceJob = await recorder.start("voice", ctx);
  let narration: NarrationWithEngine;
  try {
    narration = await narrateHistory(chapter.content, dir, narrators);
  } catch (e) {
    await voiceJob.fail(e);
    // directorJob mở trước (chạy song song) và chỉ đóng ở nhánh `scenes = await directing` phía dưới — giọng đọc
    // hỏng thì nhánh đó không bao giờ tới, director sẽ kẹt "running" mãi nếu không đóng lại ở đây.
    await directorJob.fail(e);
    throw e;
  }
  await resetVoiceFailStreak(videoId);
  await voiceJob.done({ summary: `Đọc ${narration.seconds.toFixed(0)} giây`, model: narration.engine });
  log(`Giọng đọc ${narration.seconds.toFixed(0)} giây`);
  track.log("tts", `Giọng đọc ${narration.seconds.toFixed(0)} giây`);
  track.finish("tts");
  track.start("agent");
  const { shots, places, transientPlaces } = await planHistoryScenes({ directing, narration, renderersOverride, directorJob, recorder, ctx, track, log });

  const { edl: edited, baseline, directorShots } = await runHistoryFilmEditor({ shots, cues: narration.cues, seconds: narration.seconds, dir, recorder, ctx });
  const crew = { channel: "lich-su" as const, recorder, ctx };
  let edl = await refineEdlForRetention({ ...crew, edl: edited, script: chapter.content, shots: directorShots, cues: narration.cues, seconds: narration.seconds });
  // Review vòng 1 AC-2: `styleOverrideFor` lấy camera cảnh "art" từ EDL (Film Editor AI chọn riêng cho TỪNG
  // shot), không từ `shot.camera` — ép máy quay đứng yên ở `splitLong` (storyboard.ts) chỉ thắng khi EDL AI
  // hỏng. Phải ép lại Ở ĐÚNG edl này (sau Film Editor + giữ chân, TRƯỚC khi dựng) mới chặn được AI cho các
  // phần của cùng một tranh zoom/lia riêng từng phần.
  edl = lockStillArtGroups({ edl, shots });
  track.start("images", { long: shots.length });

  const rendererContext = { era: setting, side: "the armies named in the topic, dressed exactly as in that time and place", setting, topicTerms: [chapter.title.split(":")[0].trim()] };
  const renderers = renderersOverride ?? realRenderers({ videoId, ...rendererContext, dir, log }, recorder, ctx);
  const { sceneFiles, images, artByScene } = await renderAllScenes({ shots, places, transientPlaces, renderers, dir, track, log, recorder, ctx, edl, baseline });
  let motion: ReadonlyMap<string, string> = new Map();
  if (await shouldPrepareCrewMedia(edl)) {
    const frames = sceneFiles.map((jpg, index) => ({ shotId: shotIdOf(index), jpg }));
    const artistFrames = artByScene.flatMap((art, index) => art ? [{ shotId: shotIdOf(index), jpg: art.file }] : []);
    const media = await prepareCrewMedia({ ...crew, edl, frames, artistFrames, dir, videoId });
    const applied = await applyCrewMedia({ shots, renderers, sceneFiles, artByScene, edl, graded: media.edl, clips: media.clips, baseline, sceneParallel: SCENE_PARALLEL });
    edl = applied.edl;
    motion = applied.motion;
  }
  if (edl !== edited) await writeFile(path.join(dir, "edl.json"), JSON.stringify(edl, null, 2));
  track.finish("images");
  track.start("video");

  const art = new Map(artByScene.flatMap((image, index) => image ? [[shotIdOf(index), image] as const] : []));
  // Bài AI đã duyệt tải MỘT lần cho video: dùng cho cả trộn nhạc lẫn danh sách ghi công, nên hai nơi luôn khớp nhau.
  const aiTracksByMood = await approvedTracksByMood("lich-su");
  const { file, measured, problems, decision } = await assembleHistoryVideo({
    aiTracksByMood, videoId, title: chapter.title, dir, shots, directorShots, places, renderers, sceneFiles, images, narration, track, log, recorder, ctx, edl, baseline, returnNote,
    manualSourceContext: { renderer: rendererContext, sourceMedia: { art, motion } },
  });
  if (qcBlocksFinish(decision)) throw new HistoryQcError(problems);
  log(`Video xong: ${measured.toFixed(0)} giây`);
  track.log("video", `Video xong: ${measured.toFixed(0)} giây`);
  track.finish("video");
  await track.flush();
  const musicFiles = [...new Set(musicPlanFromEdl(edl, narration.seconds, aiTracksByMood).map((segment) => segment.file))];
  recordLocalDuration({ job: "render", model: "ffmpeg+three" }, buildStartedAt);
  return { file, credits: artCredits(images), seconds: measured, images, musicFiles };
}
