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
import { compactDirectorShots } from "./crew/director-shots";
import { prepareCrewMedia, refineEdlForRetention, shouldPrepareCrewMedia } from "./crew/pre-render";
import { dossierText } from "@/lib/story/dossier";
import { checkpointDirector } from "./director-checkpoint";
import { researchStoryboardTerrain } from "./terrain-research";
import { geocodeAll, type GeoPoint } from "@/lib/story/geocode";
import { HISTORY_TEMPO, historySetting } from "@/lib/story/history";
import { directorRequest, generateStoryboard, scenesToShots, type Shot } from "@/lib/story/storyboard";
import { blackoutProblem, durationDriftProblem, imageLicenseProblems } from "./qc-machine";
import { ffmpeg, memoizeAsync, pool } from "./ffmpeg";
import { HistoryScenesPendingError, historySceneBudgetMs, historySceneBudgetStartedAt, outOfBudget, readSceneResult, sceneArtifactPaths, sceneFingerprint, writeSceneResult } from "./history-scene-store";
import { qcBlocksFinish } from "./crew/qc-outcome";
import { assembleHistoryVideo } from "./history-revision";
import { musicPlanFromEdl, runHistoryFilmEditor } from "./history-transitions";
import { loadNarrators } from "./tts-narrators";
import type { NarratorChoice } from "@/lib/tts/vieneu-voices";
import { isEngineUnavailable, narrate, narratorEngines, prefetchNarration, type Narration } from "./render";
import { withAlignedCues } from "./tts-kaggle";
import { artBreakdown, artCredits, historyArtPrompt, pickArtwork, renderAnimatedArtScene, renderArtScene, type ArtImage } from "./scene-art";
import { renderCardScene } from "./scene-card";
import { gradeFilter, styleOverridesFor } from "./scene-grade";
import { renderMapScene } from "./scene-map";
import { kaggleTerrainJob, renderTerrainScene, stopAfterFailure, terrainEngines, threeTerrainJob, validateTerrainPlan, type TerrainEngine } from "./scene-terrain";
import { ensureSprite, spriteDataUri } from "./sprites";
import { Tracker } from "./progress";
import { pickSceneRenderer, type SceneRenderers } from "./history-scene";

// Chọn cách dựng một cảnh (tự lùi cấp khi thiếu dữ liệu) chuyển sang `./history-scene` (vượt ngưỡng 400 dòng
// khi thêm vòng sửa QC Task 11) — re-export lại để giữ nguyên đường import cũ (`from "./history-render"`).
export { cardShotFor, pickSceneRenderer, type RenderedScene, type SceneJob, type SceneRenderers } from "./history-scene";
// `HistoryScenesPendingError` sống ở `history-scene-store.ts` (cùng chỗ với ngân sách thời gian) — re-export để
// giữ nguyên đường import cũ (`from "./history-render"`) cho `history-script.ts`.
export { HistoryScenesPendingError } from "./history-scene-store";

/** Giọng đọc + tên bộ máy đã đọc (vai voice ghi `model` vào crew_jobs). */
export type NarrationWithEngine = Narration & { engine: string };

/** Đọc kịch bản lịch sử: VieNeu giọng Thanh Bình (miễn phí) → ivoi giọng tài liệu (dự phòng) → Gemini. */
async function narrateHistory(content: string, dir: string, narrators: NarratorChoice, alignmentDownloaded: boolean): Promise<NarrationWithEngine> {
  for (const engine of narratorEngines({ life: false, history: true, voice: "", narrators })) {
    try {
      const voice = `${engine.prefix}${engine.narrator}`;
      const narration = await narrate(content, dir, voice, undefined, CUE_CHARS, HISTORY_TEMPO);
      const aligned = alignmentDownloaded && engine.name === "VieNeu"
        ? await withAlignedCues({ narration, dir, voice, text: content, tempo: HISTORY_TEMPO })
        : narration;
      console.log(`  Giọng ${engine.name} ${engine.narrator}`);
      return { ...aligned, engine: `${engine.name} ${engine.narrator}` };
    } catch (e) {
      if (!isEngineUnavailable(e)) throw e;
      console.warn(`  ⚠ ${engine.name} không dùng được (${e instanceof Error ? e.message : e}) — thử bộ máy kế tiếp`);
    }
  }
  const narration = await narrate(content, dir, HISTORY_GEMINI_VOICE, undefined, CUE_CHARS, HISTORY_TEMPO);
  return { ...narration, engine: `Gemini ${HISTORY_GEMINI_VOICE}` };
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
/** Giọng Gemini khi cả VieNeu lẫn ivoi đều không dùng được (trầm, hợp thuyết minh). */
const HISTORY_GEMINI_VOICE = "Algenib";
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
  return {
    terrain,
    map: async ({ shot, places, dir, out, camera, grade }) => {
      const infantry = await infantrySprite();
      await renderMapScene({ shot, places, sprites: infantry ? { infantry } : {}, dir, out, camera, grade });
    },
    card: ({ shot, out, camera, grade }) => renderCardScene({ shot, out, camera, grade }),
    art: ({ shot, art, out, camera, grade }) => renderArtScene({ shot, art, out, camera, grade }),
    findArt: ({ shot, dir }) => pickArtwork({ query: shot.artQuery ?? "", topicTerms: setup.topicTerms, dir, want: 1 }),
    drawArt: async ({ shot, dir }) => {
      const { drawImage } = await import("./images");
      const file = path.join(dir, "art-ai.jpg");
      const prompt = historyArtPrompt({ subject: shot.artPrompt ?? shot.artQuery ?? "", setting: setup.setting, narration: shot.narration });
      // Kênh lịch sử vẽ bằng Grok trước (tranh khắc sepia đúng chất kênh, chủ kênh chọn 1/12/2026), GPT làm dự phòng.
      const model = await drawImage(withCrewLessons({ text: prompt, lessons: await imageLessons() }), file, { width: VIDEO_W, height: VIDEO_H, seed: ART_SEED, prefer: "grok" });
      return { file, title: "Minh họa", url: "", license: "", artist: "", synthetic: true, model };
    },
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
    const requeue = e instanceof QuotaExhaustedError;
    await (requeue ? track.pause(reason) : track.fail(reason));
    if (!(e instanceof HistoryQcError)) {
      await db().update(videos).set({ status: requeue ? "queued" : "failed", error: reason, updatedAt: new Date() })
        .where(and(eq(videos.id, videoId), eq(videos.status, "rendering"), sql`${videos.meta}->>'historyRenderAttempt' = ${renderAttempt}`));
    }
    throw e;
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

/** Tên tiếng Việt của mỗi loại cảnh đạo diễn chọn — dùng cho tóm tắt vai director. */
const SHOT_KIND_LABEL: Record<Shot["kind"], string> = { map: "bản đồ", art: "tranh", card: "thẻ", terrain: "3D" };

/** "N cảnh: X bản đồ, Y tranh…" theo kế hoạch của đạo diễn (trước khi cảnh nào phải lùi cấp vì thiếu dữ liệu). */
function shotKindBreakdown(shots: Shot[]): string {
  const counts = new Map<Shot["kind"], number>();
  for (const shot of shots) counts.set(shot.kind, (counts.get(shot.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${n} ${SHOT_KIND_LABEL[kind]}`).join(", ");
}

/** Đầu vào của `renderAllScenes`: kế hoạch cảnh + nơi dựng + ghi crew_jobs (archivist/image-artist) + báo Tracker. */
type RenderScenesInput = { shots: Shot[]; places: Map<string, GeoPoint>; renderers: SceneRenderers; dir: string; track: Tracker; log: (text: string) => void; recorder: CrewRecorder; ctx: CrewJobCtx; edl: Edl; baseline: Edl };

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
async function renderAllScenes({ shots, places, renderers, dir, track, log, recorder, ctx, edl, baseline }: RenderScenesInput): Promise<{ sceneFiles: string[]; images: ArtImage[]; artByScene: (ArtImage | undefined)[] }> {
  // Dựng nhiều cảnh cùng lúc: mỗi cảnh chỉ ăn một nhân CPU (Resvg + ffmpeg), chạy tuần tự thì 3 nhân còn lại
  // của runner ngồi không. pool() trả kết quả ĐÚNG thứ tự đầu vào nên thứ tự cảnh không đổi.
  const styles = styleOverridesFor(edl, baseline, shots);
  let done = 0;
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
      const used = await pickSceneRenderer({ shot, places, dir: sceneDir, out: paths.mp4, renderers, style: styles[i] });
      if (!used.transientFailure) await writeSceneResult(paths, fingerprint, used);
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
  const byKind = [...spent].map(([kind, k]) => `${kind} ${k.count} cảnh ${(k.seconds / k.count).toFixed(1)}s/cảnh`).join(" · ");
  log(`⏱ Dựng ${finished.length}/${shots.length} cảnh: ${((performance.now() - scenesStarted) / MS_PER_MINUTE).toFixed(1)} phút${byKind ? ` — ${byKind}` : ""}`);
  const sceneFiles = finished.map((b) => b.out);
  const images = finished.flatMap((b) => b.images);
  const artStats = artBreakdown(images);
  const commonsSummary = `${artStats.commonsCount} tranh Commons`;
  const aiSummary = `Vẽ ${artStats.aiCount} tranh (${artStats.aiByModel.map(([m, n]) => `${m} ${n}`).join(", ")}), ${artStats.commonsCount} tranh Commons`;
  // Hết ngân sách giữa chừng (AC-1): KHÔNG phải lỗi — đã cất đủ cảnh đã dựng xong (readSceneResult lượt sau đọc
  // lại), chỉ cần dừng sạch ở đây trước khi ghép/phụ đề/QC, để `renderHistoryVideo` đưa video về lại `queued`.
  // Vai archivist/image-artist "returned" (chưa xong, chờ lượt sau) — KHÔNG "done" như đã hoàn tất hẳn.
  if (finished.length < shots.length) {
    const remaining = shots.length - finished.length;
    await archivistJob.returned(`${commonsSummary} (còn ${remaining} cảnh chưa dựng)`);
    await imageArtistJob.returned(`${aiSummary} (còn ${remaining} cảnh chưa dựng)`);
    throw new HistoryScenesPendingError(finished.length, shots.length);
  }
  await archivistJob.done({ summary: commonsSummary });
  await imageArtistJob.done({ summary: aiSummary, model: artStats.aiByModel[0]?.[0] });
  return { sceneFiles, images, artByScene: finished.map((scene) => scene.images[0]) };
}

type HistoryCrewMediaInput = Pick<RenderScenesInput, "shots" | "renderers" | "edl" | "baseline"> & {
  sceneFiles: string[];
  artByScene: (ArtImage | undefined)[];
  graded: Edl;
  clips: Map<string, string>;
};

async function applyHistoryCrewMedia({ shots, renderers, sceneFiles, artByScene, edl, graded, clips, baseline }: HistoryCrewMediaInput) {
  const motion = new Map<string, string>();
  const originalStyles = styleOverridesFor(edl, baseline, shots);
  const styles = styleOverridesFor(graded, baseline, shots);
  const oldGrades = new Map(edl.shots.map((shot) => [shot.shotId, shot.grade]));
  const gradeById = new Map(graded.shots.map((shot) => [shot.shotId, shot.grade]));
  const rejectedGrades = new Set<string>();
  const nextFiles = await pool(shots, SCENE_PARALLEL, async (shot, index) => {
    const shotId = shotIdOf(index);
    const clip = clips.get(shotId);
    const art = artByScene[index];
    const sceneDir = path.dirname(sceneFiles[index]);
    const changedGrade = oldGrades.get(shotId) !== gradeById.get(shotId);
    const out = path.join(sceneDir, "crew-scene.mp4");
    if (clip && art) {
      try {
        await renderAnimatedArtScene({ shot, art, clip, out, grade: gradeById.get(shotId) });
        motion.set(shotId, clip);
        return out;
      } catch (error) {
        console.warn(`⚠ Giữ ảnh tĩnh cho ${shotId}: ${String(error)}`);
      }
    }
    if (!changedGrade) return sceneFiles[index];
    try {
      if (art) {
        await renderers.art({ shot, art, out, ...styles[index] });
      } else {
        const grade = gradeById.get(shotId);
        const appliedGrade = originalStyles[index].grade;
        // The encoded scene cannot replace an existing grade without its original render inputs.
        if (appliedGrade && appliedGrade !== "neutral") {
          rejectedGrades.add(shotId);
          return sceneFiles[index];
        }
        if (!grade || grade === "neutral") return sceneFiles[index];
        await ffmpeg(["-i", sceneFiles[index], "-vf", gradeFilter(grade), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
      }
      return out;
    } catch (error) {
      rejectedGrades.add(shotId);
      console.warn(`⚠ Giữ tông cũ cho ${shotId}: ${String(error)}`);
      return sceneFiles[index];
    }
  });
  nextFiles.forEach((file, index) => { sceneFiles[index] = file; });
  if (!rejectedGrades.size) return { edl: graded, motion };
  return { motion, edl: { ...graded, shots: graded.shots.map((shot) => {
    const previous = oldGrades.get(shot.shotId);
    return rejectedGrades.has(shot.shotId) && previous ? { ...shot, grade: previous } : shot;
  }) } };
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
  const ctx: CrewJobCtx = { videoId, chapterId: chapter.id, seriesId: chapter.seriesId, runUrl: runUrl() };
  track.start("tts");

  const narrators = await loadNarrators(chapter.seriesId);
  // TTS_HOST=kaggle: giọng đọc trên Kaggle chạy song song với đạo diễn cảnh (LLM, chỉ cần kịch bản — không cần giọng).
  const kaggleTts = prefetchNarration({ engines: narratorEngines({ life: false, history: true, voice: "", narrators }), text: chapter.content, dir });
  const setting = historySetting({ title: chapter.title, outline: chapter.outline, dossierLead: chapter.dossier.sources[0]?.text });
  const directorJob = await recorder.start("director", ctx);
  const directing = prepareStoryboard({ videoId, chapter, setting, returnNote, renderersOverride, track });
  directing.catch(() => {}); // lỗi sẽ ném ở `await directing` bên dưới; chặn cảnh báo "unhandled" nếu giọng đọc ném trước
  const ttsOutcome = await kaggleTts?.join();
  const voiceJob = await recorder.start("voice", ctx);
  let narration: NarrationWithEngine;
  try {
    narration = await narrateHistory(chapter.content, dir, narrators, ttsOutcome?.alignmentDownloaded ?? false);
  } catch (e) {
    await voiceJob.fail(e);
    // directorJob mở trước (chạy song song) và chỉ đóng ở nhánh `scenes = await directing` phía dưới — giọng đọc
    // hỏng thì nhánh đó không bao giờ tới, director sẽ kẹt "running" mãi nếu không đóng lại ở đây.
    await directorJob.fail(e);
    throw e;
  }
  await voiceJob.done({ summary: `Đọc ${narration.seconds.toFixed(0)} giây`, model: narration.engine });
  log(`Giọng đọc ${narration.seconds.toFixed(0)} giây`);
  track.log("tts", `Giọng đọc ${narration.seconds.toFixed(0)} giây`);
  track.finish("tts");
  track.start("agent");
  let directorModel: string | undefined;
  let shots: Shot[];
  let places: Map<string, GeoPoint>;
  try {
    const plan = await directing;
    directorModel = plan.model;
    shots = scenesToShots(plan.scenes, narration.cues, narration.seconds);
    places = await geocodeAll(shots.flatMap(s => [...(s.places ?? []), ...(s.route ?? []), ...(s.battles ?? [])]));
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

  const { edl: edited, baseline, directorShots } = await runHistoryFilmEditor({ shots, cues: narration.cues, seconds: narration.seconds, dir, recorder, ctx });
  const crew = { channel: "lich-su" as const, recorder, ctx };
  let edl = await refineEdlForRetention({ ...crew, edl: edited, script: chapter.content, shots: directorShots, cues: narration.cues, seconds: narration.seconds });
  track.start("images", { long: shots.length });

  const rendererContext = { era: setting, side: "the armies named in the topic, dressed exactly as in that time and place", setting, topicTerms: [chapter.title.split(":")[0].trim()] };
  const renderers = renderersOverride ?? realRenderers({ videoId, ...rendererContext, dir, log }, recorder, ctx);
  const { sceneFiles, images, artByScene } = await renderAllScenes({ shots, places, renderers, dir, track, log, recorder, ctx, edl, baseline });
  let motion: ReadonlyMap<string, string> = new Map();
  if (await shouldPrepareCrewMedia(edl)) {
    const frames = sceneFiles.map((jpg, index) => ({ shotId: shotIdOf(index), jpg }));
    const artistFrames = artByScene.flatMap((art, index) => art ? [{ shotId: shotIdOf(index), jpg: art.file }] : []);
    const media = await prepareCrewMedia({ ...crew, edl, frames, artistFrames, dir, videoId });
    const applied = await applyHistoryCrewMedia({ shots, renderers, sceneFiles, artByScene, edl, graded: media.edl, clips: media.clips, baseline });
    edl = applied.edl;
    motion = applied.motion;
  }
  if (edl !== edited) await writeFile(path.join(dir, "edl.json"), JSON.stringify(edl, null, 2));
  track.finish("images");
  track.start("video");

  const art = new Map(artByScene.flatMap((image, index) => image ? [[shotIdOf(index), image] as const] : []));
  const { file, measured, problems, decision } = await assembleHistoryVideo({
    videoId, title: chapter.title, dir, shots, directorShots, places, renderers, sceneFiles, images, narration, track, log, recorder, ctx, edl, baseline, returnNote,
    manualSourceContext: { renderer: rendererContext, sourceMedia: { art, motion } },
  });
  if (qcBlocksFinish(decision)) throw new HistoryQcError(problems);
  log(`Video xong: ${measured.toFixed(0)} giây`);
  track.log("video", `Video xong: ${measured.toFixed(0)} giây`);
  track.finish("video");
  await track.flush();
  const musicFiles = [...new Set(musicPlanFromEdl(edl, narration.seconds).map((segment) => segment.file))];
  return { file, credits: artCredits(images), seconds: measured, images, musicFiles };
}
