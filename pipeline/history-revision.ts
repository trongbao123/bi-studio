// Ghép hậu kỳ + vòng sửa QC (spec §8.3) cho video lịch sử — tách khỏi `history-render.ts` (vượt ngưỡng 400
// dòng khi thêm vòng sửa Task 11): `assembleHistoryVideo` là bước cuối `buildHistoryVideo` gọi SAU khi mọi cảnh
// đã dựng — ghép, soát QC máy + QC AI, vá EDL + dựng lại đúng shot lỗi (`runQcAndRevise`), rồi cất vào release.
import { randomUUID } from "node:crypto";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos, type VideoMeta, type VideoQc } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { lessonsFor } from "@/lib/crew/lessons";
import { saveManualSource, type ManualSource } from "@/lib/crew/edl-draft";
import { notify } from "@/lib/notify";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import { publishPolicy } from "@/lib/crew/publish-policy";
import type { QcDecision } from "@/lib/crew/qc-score";
import type { GeoPoint } from "@/lib/story/geocode";
import type { Shot } from "@/lib/story/storyboard";
import { runUrl, type CrewJobCtx, type CrewRecorder } from "./crew";
import { qcCoverageWarning, qcDecisionStatus, qcHeldOrRejectWarning, qcKeptProblems, type QcSummaryInput } from "./crew/qc-outcome";
import { runQcAndRevise, videoQcFromRevision, type RedrawFn, type RerenderFn } from "./crew/revision";
import { lockStillArtGroups } from "./history-art-cache";
import { dedupeArtImages } from "./history-meta";
import { duration, ffmpeg, ffmpegLog } from "./ffmpeg";
import { snapshotHistoryInput, type HistoryRendererContext } from "./manual-history-input";
import { historyAudioArgs } from "./history-audio";
import { musicSourcesForFiles, type AiTracksByMood } from "./music-tracks";
import { renderColdOpen } from "./history-coldopen";
import { coldOpenFromEdl, joinWithTransitions, musicPlanFromEdl, planTransitions } from "./history-transitions";
import type { NarrationWithEngine } from "./history-render";
import { pickSceneRenderer, type SceneRenderers } from "./history-scene";
import { Tracker } from "./progress";
import { machineQc } from "./qc-machine";
import { ensureRelease, fitForRelease, shrinkBitrate, uploadAsset } from "./release";
import { renderAnimatedArtScene, type ArtImage } from "./scene-art";
import { generatedSfxTrack } from "./sfx-release";
import { styleOverridesFor } from "./scene-grade";
import { toAss } from "./text";

const VIDEO_W = 1920;
const VIDEO_H = 1080;
const SUBTITLE_SIZE = 64;
const SUBTITLE_MARGIN = 100;
/** Lề ngang phụ đề: 8% mỗi bên — chữ không bao giờ chạm mép khung. */
const SUBTITLE_SIDE_MARGIN_RATIO = 0.08;
const SUBTITLE_SIDE_MARGIN = Math.round(VIDEO_W * SUBTITLE_SIDE_MARGIN_RATIO);
const MS_PER_MINUTE = 60_000;
/** Đổi byte sang MB cho dòng log kích thước file. */
const BYTES_PER_MB = 1_000_000;

const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:");

/** Đầu vào `keepVideo` — gộp quyết định/điểm QC (`qc`, lưu `videos.qc` §8.4) với file/thời lượng/dòng tóm tắt lỗi. */
export type KeepVideoInput = { videoId: number; file: string; seconds: number; problems: string[]; decision: QcDecision; qc: VideoQc; repairedCues?: NonNullable<VideoMeta["exportCaptions"]>["cues"]; credits: NonNullable<VideoMeta["historyCredits"]> };

/**
 * Cất video vừa dựng: đẩy file lên release của video rồi ghi lại vào DB. KHÔNG cất thì file nằm trong
 * thư mục tạm của máy chạy job và mất sạch lúc job kết thúc — đúng chuyện đã xảy ra với video #91.
 * QC giữ lại thì chốt held. Video đạt QC giữ trạng thái dựng đến khi hoàn tất ghi công và ảnh bìa.
 */
async function keepVideo({ videoId, file, seconds, problems, decision, qc, credits, repairedCues }: KeepVideoInput) {
  const [video] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  if (!video) throw new Error(`Không có video #${videoId}.`);
  const priorAssetId = video.assets["long.mp4"];
  const releaseId = await ensureRelease(videoId, false);
  const exportName = `owner-revision-${randomUUID()}.mp4`;
  const assetId = await uploadAsset(videoId, releaseId, file, exportName);
  if (!assetId) throw new Error("Chưa lưu được long.mp4 lên release.");
  const status = qcDecisionStatus(decision);
  const pending = status !== "held";
  const finishMeta = { musicSources: musicSourcesForFiles(credits.musicFiles), historyCredits: credits, historyFinishPending: pending, ...(repairedCues && { exportCaptions: { assetId, cues: repairedCues } }) };
  const [promoted] = await db()
    .update(videos)
    .set({
      status: pending ? "rendering" : status,
      assets: sql`(${videos.assets} - 'short.mp4' - 'thumbnail.jpg' - 'thumb-a.jpg' - 'thumb-b.jpg' - 'thumb-c.jpg') || jsonb_build_object('long.mp4', ${assetId}::bigint)`,
      meta: sql`(coalesce(${videos.meta}, '{}'::jsonb) - 'shortQc' - 'exportCaptions' - 'historyFinishClaimedAt' - 'qcReturn') || ${JSON.stringify(finishMeta)}::jsonb`,
      durationSec: Math.round(seconds),
      error: problems.length ? problems.join("\n").slice(0, 2000) : null,
      qc: bindExportQc({ qc, assetId, timing: { kind: "export" } }),
      updatedAt: new Date(),
    })
    .where(and(
      eq(videos.id, videoId), eq(videos.status, "rendering"),
      sql`${videos.runUrl} is not distinct from ${runUrl() ?? null}::text`,
      sql`${videos.assets}->>'long.mp4' is not distinct from ${priorAssetId ? String(priorAssetId) : null}::text`,
    )).returning({ id: videos.id });
  if (!promoted) throw new Error("Bản xuất hoặc lượt dựng đã đổi trong lúc lưu kết quả QC.");
  return { assetId, releaseId };
}

/** Đầu vào `assembleHistoryFile`: cảnh đã dựng (có thể chỉ MỘT phần đổi, vòng sửa Task 11) + giọng đọc + EDL hiện hành. `tag` phân biệt file mỗi vòng sửa (xem TSDoc dưới). */
export type AssembleFileInput = { dir: string; shots: Shot[]; sceneFiles: string[]; narration: NarrationWithEngine; edl: Edl; tag: string; manualEffects?: boolean; aiTracksByMood?: AiTracksByMood };

/**
 * Ghép cảnh, đốt phụ đề, trộn tiếng, mở đầu trailer theo đúng `edl` (Film Editor) — KHÔNG soát QC/cất release,
 * chỉ dựng ra file. Tách khỏi `assembleHistoryVideo` để vòng sửa (Task 11, §8.3) gọi lại ĐÚNG bước này sau khi
 * dựng lại các shot đổi, không phải viết lại toàn bộ hậu kỳ. EDL mặc định (chưa chạy AI hoặc AI hỏng) tái tạo
 * ĐÚNG hành vi dựng cũ (`defaultEdl`), nên không có EDL thật không đổi video ra. `tag` (rỗng ở vòng 0, `.r<N>`
 * từ vòng sửa thứ N) đi vào MỌI file trung gian + file cuối (`long<tag>.mp4`) — vòng sửa không được ghi đè
 * file vòng trước (review round 1: "giữ bản điểm cao nhất" vô nghĩa nếu mọi vòng cùng đè một file).
 */
export async function assembleHistoryFile({ dir, shots, sceneFiles, narration, edl, tag, manualEffects, aiTracksByMood }: AssembleFileInput): Promise<{ file: string; measured: number; blackLog: string; openSeconds: number }> {
  const body = path.join(dir, `body${tag}.mp4`);
  await joinWithTransitions(sceneFiles, planTransitions(edl, sceneFiles), body);

  const subs = path.join(dir, `subs${tag}.ass`);
  await writeFile(subs, toAss(narration.cues, { width: VIDEO_W, height: VIDEO_H, fontSize: SUBTITLE_SIZE, marginV: SUBTITLE_MARGIN, marginH: SUBTITLE_SIDE_MARGIN }));
  const withSubs = path.join(dir, `body-subs${tag}.mp4`);
  const openingSeconds = coldOpenFromEdl(edl, shots).reduce((sum, shot) => sum + shot.end - shot.start, 0);
  // Tính theo độ dài THẬT của body (chuyển cảnh + cảnh giữ khung làm video dài hơn lời đọc): tính theo lời đọc thì
  // bitrate chạm trần 5 Mbps, file 54 phút ra 2.156 MB > giới hạn release → fitForRelease nén lại cả video
  // (~1 giờ CPU) và daily 6/12 bị cắt ở mốc 355 phút.
  const maxRate = shrinkBitrate((await duration(body)) + openingSeconds);
  await ffmpeg(["-i", body, "-vf", `subtitles='${filterPath(subs)}':fontsdir='pipeline/fonts'`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", String(maxRate), "-bufsize", String(maxRate * 2), "-an", withSubs]);
  const mixed = path.join(dir, `mixed${tag}.mp4`);
  const generatedSfx = await generatedSfxTrack({ dir, events: edl.sfx, seconds: narration.seconds });
  const syntheticEvents = edl.sfx.filter((event) => !generatedSfx?.covered.has(event));
  await ffmpeg(
    historyAudioArgs({
      voice: narration.audio,
      video: withSubs,
      shots,
      seconds: narration.seconds,
      out: mixed,
      music: musicPlanFromEdl(edl, narration.seconds, aiTracksByMood),
      drums: syntheticEvents.filter((event) => event.type === "drum").map((event) => event.at),
      shouts: syntheticEvents.filter((event) => event.type === "shout").map((event) => event.at),
      generatedSfx: manualEffects ? undefined : generatedSfx?.file,
      effects: manualEffects ? edl.sfx : undefined,
    }),
  );

  const openParts = coldOpenFromEdl(edl, shots).map((shot) => {
    const index = shots.findIndex((s) => s.from === shot.from && s.to === shot.to);
    return { shot, file: sceneFiles[index >= 0 ? index : 0] };
  });
  const coldOpen = path.join(dir, `coldopen${tag}.mp4`);
  await renderColdOpen({ parts: openParts, dir, out: coldOpen });

  const file = path.join(dir, `long${tag}.mp4`);
  await joinWithTransitions([coldOpen, mixed], [], file);

  // Review round 2 (disk): mỗi vòng sửa dựng thêm một bộ file trung gian ~bằng cả video (body/body-subs/mixed)
  // — runner GitHub chỉ ~14 GB, vài vòng sửa trên video 60-90 phút là tràn đĩa. Giữ cả cho mọi vòng chỉ để DEBUG
  // không cần thiết; xoá ngay khi `long<tag>.mp4` đã ghép xong (không ảnh hưởng `measured`/`blackLog` dưới, đo
  // trên `file`, không phải các file trung gian này).
  await Promise.all([body, withSubs, mixed].map((f) => rm(f, { force: true }).catch(() => {})));

  const measured = await duration(file);
  const blackLog = await ffmpegLog(["-i", file, "-vf", "blackdetect=d=0.6:pix_th=0.1", "-an", "-f", "null", "-"]);
  const openSeconds = await duration(coldOpen);
  const exportFile = await fitForRelease(file, measured);
  if (exportFile !== file) await rm(file);
  return { file: exportFile, measured, blackLog, openSeconds };
}

/** Ngữ cảnh phong cách kênh lịch sử cho QC AI (§Decisions task-11-brief.md) — trầm, không châm biếm, tranh đúng thời đại/văn hoá. */
export function historyQcContext(): string {
  const contextText = promptText(StoryPromptKey.HistoryQcContext);

  return contextText;
}
const UNSCORED_LABEL = "chưa chấm được";

/** Đầu vào của `assembleHistoryVideo`: cảnh đã dựng + giọng đọc + nơi cất, ghi vai post-supervisor vào crew_jobs. */
export type HistorySourceMedia = { art: ReadonlyMap<string, ArtImage>; motion: ReadonlyMap<string, string> };

export type AssembleHistoryVideoInput = {
  videoId: number; title: string; dir: string; shots: Shot[]; directorShots: DirectorShot[]; places: Map<string, GeoPoint>; renderers: SceneRenderers;
  sceneFiles: string[]; images: ArtImage[]; narration: NarrationWithEngine; track: Tracker; log: (text: string) => void; recorder: CrewRecorder; ctx: CrewJobCtx;
  edl: Edl; baseline: Edl;
  /** Ghi chú chủ kênh "Trả lại" video này (Studio, Task 12) — thêm vào `context` cho QC AI chú ý đúng chỗ bị trả. */
  returnNote?: string;
  manualSourceContext?: { renderer: HistoryRendererContext; sourceMedia: HistorySourceMedia };
  /** Bài AI đã duyệt của kênh (tải một lần ở nơi gọi); thiếu thì nhạc dùng kho cũ. */
  aiTracksByMood?: AiTracksByMood;

};

/** Đầu vào `makeHistoryRerender`/`makeHistoryRedraw`: nơi dựng lại shot đổi (dùng chung với vòng dựng ban đầu). */
export type HistoryRerenderInput = {
  dir: string; shots: Shot[]; directorShots: DirectorShot[]; places: Map<string, GeoPoint>; renderers: SceneRenderers;
  sceneFiles: string[]; images: ArtImage[]; narration: NarrationWithEngine; baseline: Edl; redrawnArt: Map<string, ArtImage>; manualEffects?: boolean; sourceMedia?: HistorySourceMedia; aiTracksByMood?: AiTracksByMood;
};

/** `rerender` (xem TSDoc dưới) + `discardRound` — truyền cả hai vào `runQcAndRevise` (`rerender`/`discardRound`). */
export type HistoryRerender = { openingDurationFor: (file: string) => number | undefined; rerender: RerenderFn; discardRound: (file: string) => Promise<void>; currentSceneFiles: () => string[]; currentMotion: () => ReadonlyMap<string, string> };

export type HistoryShotMediaInput = { directorShots: DirectorShot[]; redrawnArt: ReadonlyMap<string, ArtImage>; sourceMedia?: HistorySourceMedia; currentSceneFiles: () => string[] };

/**
 * File media HIỆN TẠI của shot để băm vào khoá cache QC: ảnh (vẽ lại thì ảnh mới) + clip chuyển động; shot không có ảnh gốc
 * (bản dựng mới, cảnh bản đồ…) thì lấy file cảnh đã dựng — an toàn hơn là bỏ sót.
 */
export function historyShotMediaFiles(o: HistoryShotMediaInput): (shotId: string) => string[] {
  return (shotId) => {
    const art = o.redrawnArt.get(shotId) ?? o.sourceMedia?.art.get(shotId);
    if (!art) return [o.currentSceneFiles()[o.directorShots.findIndex((shot) => shot.id === shotId)] ?? ""];
    const clip = o.redrawnArt.has(shotId) ? undefined : o.sourceMedia?.motion.get(shotId);
    return clip ? [art.file, clip] : [art.file];
  };
}

/**
 * Dựng lại CHỈ các shot Film Editor vừa vá (vòng sửa §8.3): shot có ảnh vẽ lại (`redrawnArt`) dùng thẳng ảnh đó,
 * còn lại dựng theo `pickSceneRenderer` bình thường (camera/grade đổi theo EDL mới) — rồi ghép lại toàn bộ hậu
 * kỳ (`assembleHistoryFile`) với EDL mới, tag riêng cho vòng gọi đó (`.r1`, `.r2`, …). File cảnh của shot đổi
 * ghi ra đường dẫn RIÊNG mỗi vòng (`scene.r<N>.mp4`) — KHÔNG đè `scene.mp4`/file vòng trước, để `runQcAndRevise`
 * "giữ bản điểm cao nhất" còn trỏ đúng nội dung của đúng vòng đó (review round 1: trước đây mọi vòng cùng đè
 * một file nên `best.file` của vòng trước luôn bị vòng sau ghi đè nội dung, dù tên biến không đổi). `sceneFiles`
 * theo dõi RIÊNG trong closure (khởi tạo từ bản vòng 0, không mutate mảng bên gọi) — vòng sau kế thừa đúng
 * cảnh vòng trước đã đổi; `images` (ghi công) vẫn dùng chung/append với bên gọi, dedupe ở bước cất release.
 *
 * Dọn đĩa (review round 2 — runner GitHub ~14 GB, nhiều vòng sửa trên video dài dễ tràn đĩa):
 * - File cảnh CŨ của một shot (dù từ bản vòng 0 hay vòng sửa trước) bị XOÁ NGAY khi shot đó được vá LẦN NỮA
 *   (ghi đè `sceneFiles[index]`) — an toàn vì mọi `long<tag>.mp4` đã dựng trước đó đã BAKE nội dung vào file,
 *   không còn đọc lại file cảnh gốc; chỉ vòng sửa tiếp theo (chưa dựng) mới cần `sceneFiles[index]` MỚI NHẤT.
 * - `discardRound(file)`: `runQcAndRevise` gọi khi một vòng (do `rerender` tạo ra) bị loại khỏi "bản tốt nhất"
 *   — xoá đúng `long<tag>.mp4` đó. KHÔNG xoá file cảnh kèm theo (có thể vẫn đang là `sceneFiles[index]` hiện
 *   hành cho vòng kế tiếp dùng dù vòng NÀY bị loại — xem nhánh xoá-khi-ghi-đè phía trên, đúng chỗ, đúng lúc).
 */
export function makeHistoryRerender(o: HistoryRerenderInput): HistoryRerender {
  const idToIndex = new Map(o.directorShots.map((shot, i) => [shot.id, i]));
  const sceneFiles = [...o.sceneFiles];
  const appliedMotion = new Map(o.sourceMedia?.motion);
  const openingDurations = new Map<string, number>();
  let round = 0;
  const rerender: RerenderFn = async (shotIds, edl) => {
    round++;
    const tag = `.r${round}`;
    const styles = styleOverridesFor(edl, o.baseline, o.shots);
    const requestedById = new Map(edl.shots.map((shot) => [shot.shotId, shot]));
    for (const shotId of shotIds) {
      const index = idToIndex.get(shotId);
      if (index === undefined) continue;
      const sceneDir = path.join(o.dir, `scene-${String(index).padStart(3, "0")}`);
      const out = path.join(sceneDir, `scene${tag}.mp4`);
      const shot = o.shots[index];
      const style = styles[index];
      const replacement = o.redrawnArt.get(shotId);
      const art = replacement ?? o.sourceMedia?.art.get(shotId);
      const requested = requestedById.get(shotId);
      const canReuseMotion = !replacement && requested?.emphasis.includes("hero_clip");
      const clip = canReuseMotion ? o.sourceMedia?.motion.get(shotId) : undefined;
      let renderedMotion = false;
      if (clip && art && shot.kind === "art") {
        renderedMotion = await renderAnimatedArtScene({ shot, art, clip, out, grade: requested?.grade }).then(
          () => true,
          (error: unknown) => {
            console.warn(`⚠ Giữ ảnh gốc khi dựng lại clip ${shotId}:`, error);
            return false;
          },
        );
      }
      if (renderedMotion && clip) appliedMotion.set(shotId, clip);
      else appliedMotion.delete(shotId);
      if (art && shot.kind === "art") {
        if (!renderedMotion) await o.renderers.art({ shot, art, out, ...style });
        o.images.push(art);
      } else {
        const used = await pickSceneRenderer({ shot, places: o.places, dir: sceneDir, out, renderers: o.renderers, style });
        o.images.push(...used.images);
      }
      const old = sceneFiles[index];
      sceneFiles[index] = out;
      if (old !== out) await rm(old, { force: true }).catch(() => {});
    }
    const rebuilt = await assembleHistoryFile({ dir: o.dir, shots: o.shots, sceneFiles, narration: o.narration, edl, tag, manualEffects: o.manualEffects, aiTracksByMood: o.aiTracksByMood });
    openingDurations.set(rebuilt.file, rebuilt.openSeconds);
    return rebuilt.file;
  };
  const discardRound = async (file: string) => rm(file, { force: true });
  return { rerender, discardRound, openingDurationFor: (file) => openingDurations.get(file), currentSceneFiles: () => [...sceneFiles], currentMotion: () => new Map(appliedMotion) };
}

/** Đầu vào `makeHistoryRedraw` — chỉ cần phần nhỏ của `HistoryRerenderInput` liên quan vẽ ảnh. */
export type HistoryRedrawInput = Pick<HistoryRerenderInput, "dir" | "shots" | "directorShots" | "renderers" | "redrawnArt">;

/** Vẽ lại ảnh một shot `art` theo ghi chú lỗi QC (`visualMatch`) — shot không phải tranh (bản đồ/thẻ) thì bỏ qua, vòng sửa chỉ sửa camera/chuyển cảnh cho loại đó. */
export function makeHistoryRedraw(o: HistoryRedrawInput): RedrawFn {
  const idToIndex = new Map(o.directorShots.map((shot, i) => [shot.id, i]));
  return async (shotId, note) => {
    const index = idToIndex.get(shotId);
    if (index === undefined || o.shots[index].kind !== "art") return;
    const sceneDir = path.join(o.dir, `scene-${String(index).padStart(3, "0")}`);
    const noted = { ...o.shots[index], artPrompt: `${o.shots[index].artPrompt ?? o.shots[index].artQuery ?? ""} (QC AI: ${note})`.trim() };
    o.redrawnArt.set(shotId, await o.renderers.drawArt({ shot: noted, dir: sceneDir }));
  };
}

/**
 * Ghép cảnh, đốt phụ đề, trộn tiếng, mở đầu trailer (`assembleHistoryFile`) rồi chạy vòng QC → sửa → dựng lại
 * (`runQcAndRevise`, spec §8.3) trước khi cất vào release — ghi vai post-supervisor (khung hậu kỳ hiện tại)
 * vào crew_jobs. Trả `problems` rỗng = QC cho phép tự đăng (`publish`); còn lại (`approval`/`held`/`reject`) →
 * một dòng `problems`, status thật đã ghi vào `videos.status`/`videos.qc` qua `keepVideo` (§8.4).
 */
export async function assembleHistoryVideo({ videoId, title, dir, shots, directorShots, places, renderers, sceneFiles, images, narration, track, log, recorder, ctx, edl, baseline, returnNote, manualSourceContext, aiTracksByMood }: AssembleHistoryVideoInput): Promise<{ file: string; measured: number; problems: string[]; decision: QcDecision }> {
  const postSupervisorJob = await recorder.start("post-supervisor", ctx);
  const postStarted = performance.now();
  try {
    const assembled = await assembleHistoryFile({ dir, shots, sceneFiles, narration, edl, tag: "", aiTracksByMood });
    track.log("video", "Đã đốt phụ đề, trộn tiếng, mở đầu trailer xong, nối video");
    log(`⏱ Ghép + phụ đề + trộn tiếng + mở đầu: ${((performance.now() - postStarted) / MS_PER_MINUTE).toFixed(1)} phút`);

    const redrawnArt = new Map<string, ArtImage>();
    const { rerender, discardRound, openingDurationFor, currentSceneFiles } = makeHistoryRerender({ dir, shots, directorShots, places, renderers, sceneFiles, images, narration, baseline, redrawnArt, sourceMedia: manualSourceContext?.sourceMedia, aiTracksByMood });
    const context = `${historyQcContext()} Đề tài: ${title}.${returnNote ? ` Chủ kênh yêu cầu xem lại: ${returnNote}` : ""}`;
    const revision = await runQcAndRevise({
      videoId,
      channel: "lich-su",
      file: assembled.file,
      shots: directorShots,
      edl,
      cues: narration.cues,
      seconds: narration.seconds + assembled.openSeconds,
      lessons: await lessonsFor({ role: "film-editor", channel: "lich-su" }),
      provider: textProvider(),
      context,
      policy: await publishPolicy("lich-su"),
      // Cold open (nếu có) đứng TRƯỚC narration trong `assembled.file` — mốc QC trên file lệch `openSeconds`
      // so với giây của `directorShots`; `edl.coldOpen` không đổi qua vòng sửa (`patchEdl` luôn giữ nguyên
      // trường này, chỉ vá `shots`) nên dùng được nguyên suốt vòng sửa, không cần tính lại mỗi vòng.
      coldOpen: assembled.openSeconds > 0 ? { seconds: assembled.openSeconds, shotIds: edl.coldOpen.shotIds } : undefined,
      rerender,
      discardRound,
      redraw: makeHistoryRedraw({ dir, shots, directorShots, renderers, redrawnArt }),
      mediaFilesOf: historyShotMediaFiles({ directorShots, redrawnArt, sourceMedia: manualSourceContext?.sourceMedia, currentSceneFiles }),
      audioFiles: [narration.audio],
      recorder,
      // Review vòng 2 AC-2: patchEdl (Film Editor AI) có thể đặt lại push_in/pan_right cho một phần trong
      // nhóm cùng tranh — `shots` ở đây là Shot[] RENDER THỜI GIAN THỰC (có artQuery/artPrompt), đúng thứ
      // `lockStillArtGroups` cần, khác `directorShots` (DirectorShot[] truyền cho `runQcAndRevise`, không có
      // artQuery/artPrompt).
      deps: { machineQc: (input) => machineQc({ ...input, images }), lockStillArt: (edl) => lockStillArtGroups({ edl, shots }) },
    });

    const measured = await duration(revision.file);
    const summary: QcSummaryInput = { decision: revision.decision, score: revision.score, issues: revision.issues, machineProblems: revision.machineProblems, errorReason: revision.errorReason };
    const problems = qcKeptProblems(summary);
    const qc = videoQcFromRevision(revision);
    log(`Cất video vào kho (${((await stat(revision.file)).size / BYTES_PER_MB).toFixed(0)} MB)`);
    const credits = {
      images: dedupeArtImages(images).map(({ title, url, license, artist, synthetic }) => ({ title, url, license, artist, synthetic })),
      musicFiles: [...new Set(musicPlanFromEdl(edl, narration.seconds, aiTracksByMood).map((segment) => segment.file))],
    };
    const repairedOpening = openingDurationFor(revision.file);
    const repairedCues = repairedOpening === undefined ? undefined : narration.cues.map((cue) => ({
      text: cue.text, start: cue.start + repairedOpening, end: cue.end + repairedOpening,
    }));
    const { assetId, releaseId } = await keepVideo({ videoId, file: revision.file, seconds: measured, problems, decision: revision.decision, qc, credits, repairedCues });
    if (assetId && revision.file === assembled.file) {
      const source: ManualSource = {
        version: 1, assetId, channel: "lich-su", seconds: narration.seconds,
        bodyOffset: assembled.openSeconds, shots: directorShots, cues: narration.cues, edl,
      };
      if (releaseId && revision.rounds === 0 && manualSourceContext) {
        source.bundle = await snapshotHistoryInput({ videoId, releaseId, source, shots, sceneFiles, places, baseline, narration, renderer: manualSourceContext.renderer, ...manualSourceContext.sourceMedia })
          .catch((error: unknown) => {
            console.warn("Không lưu được clip nguồn cho Xưởng xuất video:", error);
            return undefined;
          });
      }
      await saveManualSource(videoId, source).catch((error: unknown) => console.warn("Không lưu được timeline của bản xuất lịch sử:", error));
    }
    // keepVideo() đã đẩy long.mp4 lên release — `dir` (cảnh + cache .render/history-<id>, ~4,4 GB/video) không
    // còn cần trên máy CI nữa (I3 review round 1): không dọn thì mỗi video tích lại, sát trần 10 GB/repo của
    // cache GitHub Actions. Giữ nguyên lúc dev/test (đọc lại file trong `dir` để soi kết quả render cục bộ).
    // Xoá CẢ KHI QC `held`/`reject` (long.mp4 vẫn đã lên release, đủ an toàn) — lượt dựng lại sau đó (chủ kênh
    // sửa rồi "Soát lại", hoặc tự động với storyboard mới) sẽ KHÔNG còn cảnh nào trong `.render` để dùng lại,
    // phải dựng lại từ đầu; đây là chủ ý (C2 review round 1/2: vân tay cũ gắn với storyboard/giọng đọc cũ,
    // dùng lại chỉ khi đúng cả vân tay nên dựng lại từ đầu vẫn an toàn, chỉ tốn thêm thời gian).
    if (process.env.GITHUB_ACTIONS) {
      await rm(dir, { recursive: true, force: true }).catch((error: unknown) => console.warn(`⚠ Không dọn được ${dir}:`, error));
    }
    const coverageWarning = qcCoverageWarning(videoId, revision.aiCoverage);
    if (coverageWarning) await notify(coverageWarning);
    const heldOrRejectWarning = qcHeldOrRejectWarning(videoId, summary);
    if (heldOrRejectWarning) await notify(heldOrRejectWarning);
    await postSupervisorJob.done({ summary: `Ghép ${shots.length} cảnh, QC ${revision.decision} (điểm ${revision.score ?? UNSCORED_LABEL}, ${revision.rounds} vòng sửa)` });
    return { file: revision.file, measured, problems, decision: revision.decision };
  } catch (e) {
    await postSupervisorJob.fail(e);
    throw e;
  } finally {
    // Ảnh vẽ lại (vòng sửa) nối thêm vào `images` qua các vòng có thể trùng ảnh Commons đã dùng ở shot khác
    // (minor review round 1) — dedupe tại chỗ (mảng DÙNG CHUNG với bên gọi) để `artCredits(images)` ở
    // `buildHistoryVideo` không ghi công lặp, dù vòng sửa dừng giữa chừng vì lỗi (throw) vẫn dedupe được.
    images.splice(0, images.length, ...dedupeArtImages(images));
  }
}

