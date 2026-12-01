// Ghép video kênh lịch sử: chọn cách dựng cho từng cảnh (lùi cấp khi thiếu dữ liệu), nối lại, trộn tiếng,
// rồi kiểm tra trước khi cho đăng. Thiếu dữ liệu không bao giờ để khung trống — luôn có cảnh thay thế.
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { loadSecrets } from "@/lib/secrets";
import type { Edl } from "@/lib/crew/edl";
import { CrewRecorder, runUrl, type CrewJobCtx } from "./crew";
import { dossierText } from "@/lib/story/dossier";
import { geocodeAll, type GeoPoint } from "@/lib/story/geocode";
import { HISTORY_TEMPO, historySetting } from "@/lib/story/history";
import { directScript, scenesToShots, type Shot } from "@/lib/story/storyboard";
import { duration, ffmpeg, ffmpegLog, memoizeAsync, pool } from "./ffmpeg";
import { ensureRelease, fitForRelease, uploadAsset } from "./release";
import { historyAudioArgs } from "./history-audio";
import { renderColdOpen } from "./history-coldopen";
import { beatsOfEdl, coldOpenFromEdl, joinWithTransitions, musicPlanFromEdl, planTransitions, runHistoryFilmEditor } from "./history-transitions";
import { loadNarrators } from "./tts-narrators";
import type { NarratorChoice } from "@/lib/tts/vieneu-voices";
import { isEngineUnavailable, narrate, narratorEngines, prefetchNarration, type Narration } from "./render";
import { artCredits, historyArtPrompt, pickArtwork, renderArtScene, type ArtImage } from "./scene-art";
import { renderCardScene } from "./scene-card";
import { styleOverridesFor, type EdlStyle } from "./scene-grade";
import { renderMapScene } from "./scene-map";
import { kaggleTerrainJob, renderTerrainScene, stopAfterFailure, terrainBudget, terrainEngines, threeTerrainBudget, threeTerrainJob, type TerrainEngine } from "./scene-terrain";
import { ensureSprite, spriteDataUri } from "./sprites";
import { Tracker } from "./progress";
import { toAss } from "./text";

/** Các cách dựng cảnh (tiêm vào để test không chạy ffmpeg). */
export type SceneRenderers = {
  /** Trả false khi không dựng được cảnh 3D (hết giờ Kaggle, thiếu toạ độ) → lùi về bản đồ 2D. */
  terrain: (o: { shot: Shot; places: Map<string, GeoPoint>; dir: string; out: string }) => Promise<boolean>;
  map: (o: { shot: Shot; places: Map<string, GeoPoint>; dir: string; out: string } & EdlStyle) => Promise<void>;
  card: (o: { shot: Shot; out: string } & EdlStyle) => Promise<void>;
  art: (o: { shot: Shot; art: ArtImage; out: string } & EdlStyle) => Promise<void>;
  findArt: (o: { shot: Shot; dir: string }) => Promise<ArtImage[]>;
  drawArt: (o: { shot: Shot; dir: string }) => Promise<ArtImage>;
};

export type SceneJob = { shot: Shot; places: Map<string, GeoPoint>; dir: string; out: string; renderers: SceneRenderers; style?: EdlStyle };
/** Cảnh đã dựng: loại thật sự dùng (có thể khác loại đạo diễn chọn nếu phải lùi) + ảnh đã dùng (để ghi công). */
export type RenderedScene = { kind: Shot["kind"]; images: ArtImage[] };

/** Địa danh của cảnh đã tra được toạ độ. */
const knownPlaces = (shot: Shot, places: Map<string, GeoPoint>) => (shot.route ?? shot.places ?? []).filter((name) => places.has(name));

/** Chữ tả tranh mà đạo diễn ghi cho cảnh; rỗng thì không tìm được mà cũng không vẽ được gì. */
const artSubject = (shot: Shot) => `${shot.artQuery ?? ""} ${shot.artPrompt ?? ""}`.trim();

/**
 * Tranh cho một cảnh: tìm tranh cổ trước, không có thì nhờ AI vẽ. Trả null khi chịu thua —
 * một cảnh không có tranh chỉ nên lùi về thẻ chữ, không được quyền giết cả job dựng 500+ cảnh.
 */
async function artFor({ shot, dir, renderers }: Pick<SceneJob, "shot" | "dir" | "renderers">): Promise<ArtImage | null> {
  if (!artSubject(shot)) {
    console.warn("⚠ Cảnh tranh không có artQuery lẫn artPrompt — lùi về thẻ chữ");
    return null;
  }
  try {
    const found = await renderers.findArt({ shot, dir });
    return found[0] ?? (await renderers.drawArt({ shot, dir }));
  } catch (e) {
    console.warn("⚠ Cảnh tranh: tìm và vẽ đều hỏng — lùi về thẻ chữ:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Dựng một cảnh, tự lùi cấp khi thiếu dữ liệu: 3D → bản đồ 2D → thẻ chữ; tranh tư liệu → AI vẽ (đóng nhãn "Minh họa")
 * → thẻ chữ. Luôn ra được một file, không bao giờ để khung trống.
 */
/** Giọng đọc + tên bộ máy đã đọc (vai voice ghi `model` vào crew_jobs). */
export type NarrationWithEngine = Narration & { engine: string };

/** Đọc kịch bản lịch sử: VieNeu giọng Thanh Bình (miễn phí) → ivoi giọng tài liệu (dự phòng) → Gemini. */
async function narrateHistory(content: string, dir: string, narrators: NarratorChoice): Promise<NarrationWithEngine> {
  for (const engine of narratorEngines({ life: false, history: true, voice: "", narrators })) {
    try {
      const narration = await narrate(content, dir, `${engine.prefix}${engine.narrator}`, undefined, CUE_CHARS, HISTORY_TEMPO);
      console.log(`  Giọng ${engine.name} ${engine.narrator}`);
      return { ...narration, engine: `${engine.name} ${engine.narrator}` };
    } catch (e) {
      if (!isEngineUnavailable(e)) throw e;
      console.warn(`  ⚠ ${engine.name} không dùng được (${e instanceof Error ? e.message : e}) — thử bộ máy kế tiếp`);
    }
  }
  const narration = await narrate(content, dir, HISTORY_GEMINI_VOICE, undefined, CUE_CHARS, HISTORY_TEMPO);
  return { ...narration, engine: `Gemini ${HISTORY_GEMINI_VOICE}` };
}

/**
 * Dựng một cảnh, tự lùi cấp khi thiếu dữ liệu (3D → bản đồ 2D → thẻ chữ; tranh tư liệu → AI vẽ → thẻ chữ).
 * `style` (camera/grade) do bên gọi tính sẵn bằng `styleOverrideFor` (so EDL với `defaultEdl`) — thiếu thì
 * renderer tự giữ hành vi mặc định hôm nay (không zoompan/tông màu mới trên thẻ/bản đồ khi chưa có EDL thật).
 */
export async function pickSceneRenderer({ shot, places, dir, out, renderers, style = {} }: SceneJob): Promise<RenderedScene> {
  if (shot.kind === "card") {
    await renderers.card({ shot: cardShotFor(shot), out, ...style });
    return { kind: "card", images: [] };
  }
  if (shot.kind === "art") {
    const art = await artFor({ shot, dir, renderers });
    if (art) {
      await renderers.art({ shot, art, out, ...style });
      return { kind: "art", images: [art] };
    }
    await renderers.card({ shot: cardShotFor(shot), out, ...style });
    return { kind: "card", images: [] };
  }
  // map / terrain: cần ít nhất 2 địa danh có toạ độ, không thì chuyển sang thẻ chữ.
  if (knownPlaces(shot, places).length < 2) {
    await renderers.card({ shot: cardShotFor(shot), out, ...style });
    return { kind: "card", images: [] };
  }
  if (shot.kind === "terrain" && (await renderers.terrain({ shot, places, dir, out }))) return { kind: "terrain", images: [] };
  await renderers.map({ shot, places, dir, out, ...style });
  return { kind: "map", images: [] };
}

/** Chữ tiêu đề thẻ lùi cấp tối đa — dài hơn thì cắt ở ranh giới từ. */
const FALLBACK_CARD_CHARS = 42;

/** Cắt ở ranh giới từ, không vượt `max` ký tự. */
function clipAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1).replace(/\s+\S*$/, "");
  return (cut || text.slice(0, max)).replace(/[\s,;:–—]+$/, "");
}

/**
 * Thẻ chữ cho cảnh phải lùi cấp (tranh/bản đồ thiếu dữ liệu): đạo diễn không viết `title` cho các cảnh đó nên thẻ ra vệt đỏ trống
 * (video #10094). Lấy chữ theo thứ tự: tiêu đề → dòng phụ → địa danh đầu → lời đọc của cảnh. Không có gì thì giữ nguyên (thẻ chỉ có nền giấy).
 */
export function cardShotFor(shot: Shot): Shot {
  if (shot.title?.trim()) return shot;
  const place = (shot.route ?? shot.places ?? [])[0]?.split(",")[0].trim();
  const text = shot.subtitle?.trim() || place || shot.narration?.trim() || "";
  if (!text) return shot;
  return { ...shot, title: clipAtWord(text, FALLBACK_CARD_CHARS), subtitle: undefined };
}

/** Lệch quá ngần này giây so với giọng đọc là hỏng (hình hết trước tiếng hoặc ngược lại). */
const MAX_LENGTH_DRIFT = 2;

export type QcInput = {
  /** Độ dài giọng đọc (giây) và độ dài video đo được. */
  seconds: number;
  measured: number;
  /** Log của ffmpeg blackdetect. */
  blackLog: string;
  shots: Shot[];
  images: ArtImage[];
};

/** Soát video trước khi đăng; trả danh sách lỗi (rỗng = đạt). Còn lỗi thì giữ video lại, không đăng. */
export async function historyQc({ seconds, measured, blackLog, shots, images }: QcInput): Promise<string[]> {
  const problems: string[] = [];
  if (Math.abs(measured - seconds) > MAX_LENGTH_DRIFT)
    problems.push(`Độ dài video ${measured.toFixed(1)} giây lệch ${Math.abs(measured - seconds).toFixed(1)} giây so với giọng đọc ${seconds.toFixed(1)} giây`);
  if (/black_start/.test(blackLog)) problems.push(`Video có khoảng đen: ${blackLog.match(/black_start:[\d.]+/g)?.join(", ")}`);
  for (const image of images) {
    if (image.synthetic) continue;
    if (!image.license || !image.url) problems.push(`Ảnh "${image.title}" thiếu giấy phép hoặc đường dẫn để ghi công`);
  }
  if (!shots.length) problems.push("Không có cảnh nào");
  return problems;
}

const VIDEO_W = 1920;
const VIDEO_H = 1080;
const SUBTITLE_SIZE = 64;
const SUBTITLE_MARGIN = 100;
/** Lề ngang phụ đề: 8% mỗi bên — chữ không bao giờ chạm mép khung. */
const SUBTITLE_SIDE_MARGIN_RATIO = 0.08;
const SUBTITLE_SIDE_MARGIN = Math.round(VIDEO_W * SUBTITLE_SIDE_MARGIN_RATIO);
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
/** Đổi byte sang MB cho dòng log kích thước file. */
const BYTES_PER_MB = 1_000_000;
const SCENE_PARALLEL = Math.max(1, Number(process.env.SCENE_PARALLEL ?? SCENE_PARALLEL_DEFAULT));
const ART_SEED = 11;

const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:");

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
function realRenderers(setup: RendererSetup, recorder: CrewRecorder, ctx: CrewJobCtx): SceneRenderers {
  // Chuỗi cảnh 3D: three.js → (TERRAIN_KAGGLE_FALLBACK=1) Kaggle → false (bản đồ 2D) → thẻ chữ. Mỗi engine một ngân sách + một cầu dao.
  const threeRun = {
    engine: "three" as const,
    budget: threeTerrainBudget(),
    renderThree: stopAfterFailure(threeTerrainJob({ log: setup.log }), (reason) => setup.log(`Tắt cảnh 3D three.js cho cả video sau lần hỏng đầu tiên (${reason}) — các cảnh sau lùi engine kế/bản đồ 2D`), "three.js"),
  };
  const kaggleRun = {
    engine: "kaggle" as const,
    budget: terrainBudget(),
    runOnKaggle: stopAfterFailure(kaggleTerrainJob({ videoId: setup.videoId, log: setup.log }), (reason) =>
      setup.log(`Tắt cảnh 3D cho cả video sau lần Kaggle hỏng đầu tiên (${reason}) — các cảnh sau dùng bản đồ 2D`),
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
      const model = await drawImage(prompt, file, { width: VIDEO_W, height: VIDEO_H, seed: ART_SEED, prefer: "grok" });
      return { file, title: "Minh họa", url: "", license: "", artist: "", synthetic: true, model };
    },
  };
}

/** Video không qua soát QC — giữ lại, không đăng. */
export class HistoryQcError extends Error {
  constructor(readonly problems: string[]) {
    super(`Video chưa đạt kiểm tra:\n- ${problems.join("\n- ")}`);
  }
}

/**
 * Cất video vừa dựng: đẩy file lên release của video rồi ghi lại vào DB. KHÔNG cất thì file nằm trong
 * thư mục tạm của máy chạy job và mất sạch lúc job kết thúc — đúng chuyện đã xảy ra với video #91.
 * Cất cả khi QC trượt, để chủ kênh còn xem tận mắt hỏng ở đâu.
 */
async function keepVideo(videoId: number, file: string, seconds: number, problems: string[]) {
  const releaseId = await ensureRelease(videoId, true);
  // Quá 2 GiB thì GitHub từ chối → nén lại trước; vẫn đẩy lên với tên long.mp4 (publish đọc tên này).
  await uploadAsset(videoId, releaseId, await fitForRelease(file, seconds), "long.mp4");
  await db()
    .update(videos)
    .set({
      status: problems.length ? "failed" : "ready",
      durationSec: Math.round(seconds),
      error: problems.length ? problems.join("\n").slice(0, 2000) : null,
      updatedAt: new Date(),
    })
    .where(eq(videos.id, videoId));
}

/**
 * Dựng trọn video lịch sử cho `videoId`: giọng đọc → Claude đạo diễn → dựng từng cảnh (tự lùi cấp) →
 * mở đầu trailer → nối, đốt phụ đề, trộn tiếng → soát QC → cất vào release. Không đạt QC thì vẫn cất
 * file lại nhưng ném HistoryQcError (không đăng). `images`/`musicFiles`: để bên gọi (historyauto) ghi công
 * và chọn ảnh thumbnail — không phải vẽ lại hay tính lại gì ở đây.
 */
export async function renderHistoryVideo(videoId: number): Promise<{ file: string; credits: string; seconds: number; images: ArtImage[]; musicFiles: string[] }> {
  await loadSecrets(true);
  const chapter = await loadHistoryChapter(videoId);
  if (!chapter?.content) throw new Error(`Video #${videoId} chưa có kịch bản`);
  if (!chapter.dossier) throw new Error(`Chương #${chapter.id} chưa gom hồ sơ tư liệu`);
  const dir = path.resolve(".render", `history-${videoId}`);
  await mkdir(dir, { recursive: true });
  // Đánh dấu đang dựng ngay từ đầu: không có dòng này thì màn Studio treo ở "Chờ render" suốt mấy tiếng.
  await db().update(videos).set({ status: "rendering", error: null, runUrl: runUrl() ?? null, updatedAt: new Date() }).where(eq(videos.id, videoId));
  // Tracker mới (không nối tiến độ cũ): nếu không, Studio giữ mãi dòng tiến độ của lần chạy trước của video này.
  const track = new Tracker(videoId);
  try {
    return await buildHistoryVideo({ videoId, chapter: { ...chapter, content: chapter.content, dossier: chapter.dossier }, dir, track });
  } catch (e) {
    await track.fail(e instanceof Error ? e.message : String(e));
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
export type HistoryBuild = { videoId: number; chapter: HistoryChapter; dir: string; track: Tracker; recorder?: CrewRecorder; renderers?: SceneRenderers };

/** Tên tiếng Việt của mỗi loại cảnh đạo diễn chọn — dùng cho tóm tắt vai director. */
const SHOT_KIND_LABEL: Record<Shot["kind"], string> = { map: "bản đồ", art: "tranh", card: "thẻ", terrain: "3D" };

/** "N cảnh: X bản đồ, Y tranh…" theo kế hoạch của đạo diễn (trước khi cảnh nào phải lùi cấp vì thiếu dữ liệu). */
function shotKindBreakdown(shots: Shot[]): string {
  const counts = new Map<Shot["kind"], number>();
  for (const shot of shots) counts.set(shot.kind, (counts.get(shot.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${n} ${SHOT_KIND_LABEL[kind]}`).join(", ");
}

/** Ảnh đã vẽ AI (đếm theo model) và ảnh tư liệu Commons của cả video — vai archivist/image-artist ghi vào crew_jobs. */
function artBreakdown(images: ArtImage[]) {
  const ai = images.filter((i) => i.synthetic);
  const byModel = new Map<string, number>();
  for (const img of ai) byModel.set(img.model ?? "?", (byModel.get(img.model ?? "?") ?? 0) + 1);
  return { aiCount: ai.length, aiByModel: [...byModel], commonsCount: images.length - ai.length };
}

/** Đầu vào của `renderAllScenes`: kế hoạch cảnh + nơi dựng + ghi crew_jobs (archivist/image-artist) + báo Tracker. */
type RenderScenesInput = { shots: Shot[]; places: Map<string, GeoPoint>; renderers: SceneRenderers; dir: string; track: Tracker; log: (text: string) => void; recorder: CrewRecorder; ctx: CrewJobCtx; edl: Edl; baseline: Edl };

/**
 * Dựng từng cảnh song song (pool), ghi vai archivist (ảnh Commons tìm được) và image-artist (ảnh AI vẽ, đếm
 * theo model) vào crew_jobs — tách khỏi `buildHistoryVideo` cho hàm chính khỏi vượt ngưỡng độ dài. Máy quay/
 * tông màu mỗi cảnh lấy từ `styleOverridesFor(edl, baseline, shots)` — thẻ/bản đồ chỉ nhận camera/grade khi
 * Film Editor THỰC SỰ đổi khác `baseline` (`defaultEdl`); tranh luôn nhận (hành vi tranh không đổi từ trước Task 6).
 */
async function renderAllScenes({ shots, places, renderers, dir, track, log, recorder, ctx, edl, baseline }: RenderScenesInput): Promise<{ sceneFiles: string[]; images: ArtImage[] }> {
  // Dựng nhiều cảnh cùng lúc: mỗi cảnh chỉ ăn một nhân CPU (Resvg + ffmpeg), chạy tuần tự thì 3 nhân còn lại
  // của runner ngồi không. pool() trả kết quả ĐÚNG thứ tự đầu vào nên thứ tự cảnh không đổi.
  const styles = styleOverridesFor(edl, baseline, shots);
  let done = 0;
  // ⏱ theo loại cảnh THẬT (sau khi lùi cấp): tổng giây và số cảnh — để biết lần sau nên tối ưu loại nào.
  const spent = new Map<string, { seconds: number; count: number }>();
  const scenesStarted = performance.now();
  const archivistJob = await recorder.start("archivist", ctx);
  const imageArtistJob = await recorder.start("image-artist", ctx);
  let built: { out: string; images: ArtImage[] }[];
  try {
    built = await pool(shots, SCENE_PARALLEL, async (shot, i) => {
      const sceneStarted = performance.now();
      const sceneDir = path.join(dir, `scene-${String(i).padStart(3, "0")}`);
      await mkdir(sceneDir, { recursive: true });
      const out = path.join(sceneDir, "scene.mp4");
      const used = await pickSceneRenderer({ shot, places, dir: sceneDir, out, renderers, style: styles[i] });
      const kindSpent = spent.get(used.kind) ?? { seconds: 0, count: 0 };
      spent.set(used.kind, { seconds: kindSpent.seconds + (performance.now() - sceneStarted) / MS_PER_SECOND, count: kindSpent.count + 1 });
      // Khung PNG chỉ để ghép ra mp4 của cảnh (~103 KB/khung, ~13 MB mỗi cảnh 5 giây) — giữ lại cả 456 cảnh
      // là ~6 GB đĩa runner, đủ để job chết vì hết chỗ ở khúc cuối.
      await rm(path.join(sceneDir, "frames"), { recursive: true, force: true });
      done++;
      track.tick("images", "long");
      if (done % PROGRESS_EVERY === 0 || done === shots.length) log(`Dựng cảnh ${done}/${shots.length}`);
      return { out, images: used.images };
    });
  } catch (e) {
    await archivistJob.fail(e);
    await imageArtistJob.fail(e);
    throw e;
  }
  const byKind = [...spent].map(([kind, k]) => `${kind} ${k.count} cảnh ${(k.seconds / k.count).toFixed(1)}s/cảnh`).join(" · ");
  log(`⏱ Dựng ${shots.length} cảnh: ${((performance.now() - scenesStarted) / MS_PER_MINUTE).toFixed(1)} phút — ${byKind}`);
  const sceneFiles = built.map((b) => b.out);
  const images = built.flatMap((b) => b.images);
  const artStats = artBreakdown(images);
  await archivistJob.done({ summary: `${artStats.commonsCount} tranh Commons` });
  await imageArtistJob.done({
    summary: `Vẽ ${artStats.aiCount} tranh (${artStats.aiByModel.map(([m, n]) => `${m} ${n}`).join(", ")}), ${artStats.commonsCount} tranh Commons`,
    model: artStats.aiByModel[0]?.[0],
  });
  return { sceneFiles, images };
}

/** Đầu vào của `assembleHistoryVideo`: cảnh đã dựng + giọng đọc + nơi cất, ghi vai post-supervisor vào crew_jobs. */
type AssembleVideoInput = {
  videoId: number; dir: string; shots: Shot[]; sceneFiles: string[]; images: ArtImage[]; narration: NarrationWithEngine; track: Tracker; log: (text: string) => void; recorder: CrewRecorder; ctx: CrewJobCtx; edl: Edl;
};

/**
 * Ghép cảnh, đốt phụ đề, trộn tiếng, mở đầu trailer, soát QC rồi cất vào release — ghi vai post-supervisor
 * (khung hậu kỳ hiện tại) vào crew_jobs. Trả `problems` rỗng = QC đạt; bên gọi tự quyết định ném `HistoryQcError`.
 * Nối cảnh/nhạc/sfx/mở đầu đi theo đúng `edl` (Film Editor, Task 5) — EDL mặc định (chưa chạy AI hoặc AI hỏng)
 * tái tạo ĐÚNG hành vi dựng cũ (`defaultEdl`), nên không có EDL thật không đổi video ra.
 */
async function assembleHistoryVideo({ videoId, dir, shots, sceneFiles, images, narration, track, log, recorder, ctx, edl }: AssembleVideoInput): Promise<{ file: string; measured: number; problems: string[] }> {
  const postSupervisorJob = await recorder.start("post-supervisor", ctx);
  const postStarted = performance.now();
  try {
    const body = path.join(dir, "body.mp4");
    await joinWithTransitions(sceneFiles, planTransitions(edl, sceneFiles), body);

    const subs = path.join(dir, "subs.ass");
    await writeFile(subs, toAss(narration.cues, { width: VIDEO_W, height: VIDEO_H, fontSize: SUBTITLE_SIZE, marginV: SUBTITLE_MARGIN, marginH: SUBTITLE_SIDE_MARGIN }));
    const withSubs = path.join(dir, "body-subs.mp4");
    await ffmpeg(["-i", body, "-vf", `subtitles='${filterPath(subs)}':fontsdir='pipeline/fonts'`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-an", withSubs]);
    track.log("video", "Đã đốt phụ đề, trộn tiếng");
    const mixed = path.join(dir, "mixed.mp4");
    await ffmpeg(
      historyAudioArgs({
        voice: narration.audio,
        video: withSubs,
        shots,
        seconds: narration.seconds,
        out: mixed,
        music: musicPlanFromEdl(edl, narration.seconds),
        drums: beatsOfEdl(edl, "drum"),
        shouts: beatsOfEdl(edl, "shout"),
      }),
    );

    const openParts = coldOpenFromEdl(edl, shots).map((shot) => {
      const index = shots.findIndex((s) => s.from === shot.from && s.to === shot.to);
      return { shot, file: sceneFiles[index >= 0 ? index : 0] };
    });
    const coldOpen = path.join(dir, "coldopen.mp4");
    await renderColdOpen({ parts: openParts, dir, out: coldOpen });

    track.log("video", "Mở đầu trailer xong, nối video");
    const file = path.join(dir, "long.mp4");
    await joinWithTransitions([coldOpen, mixed], [], file);

    log(`⏱ Ghép + phụ đề + trộn tiếng + mở đầu: ${((performance.now() - postStarted) / MS_PER_MINUTE).toFixed(1)} phút`);
    const measured = await duration(file);
    const blackLog = await ffmpegLog(["-i", file, "-vf", "blackdetect=d=0.6:pix_th=0.1", "-an", "-f", "null", "-"]);
    const openSeconds = openParts.reduce((n, p) => n + (p.shot.end - p.shot.start), 0);
    const problems = await historyQc({ seconds: narration.seconds + openSeconds, measured, blackLog, shots, images });
    log(`Cất video vào kho (${((await stat(file)).size / BYTES_PER_MB).toFixed(0)} MB)`);
    await keepVideo(videoId, file, measured, problems);
    await postSupervisorJob.done({ summary: `Ghép ${shots.length} cảnh, video ${measured.toFixed(0)} giây${problems.length ? ` — ${problems.length} lỗi QC` : ""}` });
    return { file, measured, problems };
  } catch (e) {
    await postSupervisorJob.fail(e);
    throw e;
  }
}

/**
 * Dựng trọn video lịch sử theo đúng các bước cũ của `renderHistoryVideo` (giọng đọc → đạo diễn chia cảnh → dựng
 * cảnh → ghép hậu kỳ → QC → cất release), SONG SONG ghi "ai làm gì, tới đâu" vào `crew_jobs` (spec §6) cho từng
 * vai đang có (voice/director/archivist/image-artist/post-supervisor) — không đổi hành vi dựng. `recorder`/
 * `renderers` tiêm được để test chạy không cần DB/ffmpeg/Commons/Codex thật.
 */
// clean-scan-allow: tên `buildHistoryVideo` đã có ở pipeline/history-script.ts (hàm CLI gọi renderVideo) nhưng là lớp khác
// — đây là bước dựng nội bộ của renderHistoryVideo (hàm này), có từ trước lúc chưa export; chỉ export để test tiêm renderers/recorder giả.
export async function buildHistoryVideo({ videoId, chapter, dir, track, recorder = new CrewRecorder(), renderers: renderersOverride }: HistoryBuild) {
  const log = (text: string) => console.log(`  ${text}`);
  const ctx: CrewJobCtx = { videoId, chapterId: chapter.id, seriesId: chapter.seriesId, runUrl: runUrl() };
  track.start("tts");

  const narrators = await loadNarrators(chapter.seriesId);
  // TTS_HOST=kaggle: giọng đọc trên Kaggle chạy song song với đạo diễn cảnh (LLM, chỉ cần kịch bản — không cần giọng).
  const kaggleTts = prefetchNarration({ engines: narratorEngines({ life: false, history: true, voice: "", narrators }), text: chapter.content, dir });
  const setting = historySetting({ title: chapter.title, outline: chapter.outline, dossierLead: chapter.dossier.sources[0]?.text });
  const directorJob = await recorder.start("director", ctx);
  const directing = directScript(textProvider(), chapter.content, dossierText(chapter.dossier), setting);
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
  await voiceJob.done({ summary: `Đọc ${narration.seconds.toFixed(0)} giây`, model: narration.engine });
  log(`Giọng đọc ${narration.seconds.toFixed(0)} giây`);
  track.log("tts", `Giọng đọc ${narration.seconds.toFixed(0)} giây`);
  track.finish("tts");
  track.start("agent");
  let scenes: Awaited<ReturnType<typeof directScript>>;
  try {
    scenes = await directing;
  } catch (e) {
    await directorJob.fail(e);
    throw e;
  }
  const shots = scenesToShots(scenes, narration.cues, narration.seconds);
  await directorJob.done({ summary: `Chia ${shots.length} cảnh: ${shotKindBreakdown(shots)}`, model: textProvider().lastModel });
  log(`Đạo diễn ${shots.length} cảnh`);
  track.log("agent", `Đạo diễn ${shots.length} cảnh`);
  track.finish("agent");

  const { edl, baseline } = await runHistoryFilmEditor({ shots, cues: narration.cues, seconds: narration.seconds, dir, recorder, ctx });
  track.start("images", { long: shots.length });

  const places = await geocodeAll(shots.flatMap((s) => [...(s.places ?? []), ...(s.route ?? []), ...(s.battles ?? [])]));
  const renderers =
    renderersOverride ??
    realRenderers({ videoId, era: setting, side: "the armies named in the topic, dressed exactly as in that time and place", setting, topicTerms: [chapter.title.split(":")[0].trim()], dir, log }, recorder, ctx);
  const { sceneFiles, images } = await renderAllScenes({ shots, places, renderers, dir, track, log, recorder, ctx, edl, baseline });
  track.finish("images");
  track.start("video");

  const { file, measured, problems } = await assembleHistoryVideo({ videoId, dir, shots, sceneFiles, images, narration, track, log, recorder, ctx, edl });
  if (problems.length) throw new HistoryQcError(problems);
  log(`Video xong: ${measured.toFixed(0)} giây`);
  track.log("video", `Video xong: ${measured.toFixed(0)} giây`);
  track.finish("video");
  await track.flush();
  const musicFiles = [...new Set(musicPlanFromEdl(edl, narration.seconds).map((segment) => segment.file))];
  return { file, credits: artCredits(images), seconds: measured, images, musicFiles };
}
