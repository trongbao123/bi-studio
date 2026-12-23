import { mkdir } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { videos, type VideoQc } from "@/db/schema";
import { QC_CRITERIA } from "@/lib/crew/qc-types";
import { FOOTBALL_WARNING_CHARS, FOOTBALL_WARNING_LIMIT } from "@/lib/football/constants/publication.constant";
import { footballSceneIssues } from "@/lib/football/scene-checks";
import { planFootballScenes, spokenSegments } from "@/lib/football/scenes";
import type { SegmentTiming } from "@/lib/football/scene-input";
import { FootballQcError } from "./football-qc-error";
import { discardFootballRenderDir, footballRenderDir, pruneFootballRenderDirs } from "./football-render-cache";
import type { FootballBulletinSnapshot } from "@/lib/football/edition-bulletin";
import { FootballAutoOutcome } from "@/lib/football/enums/FootballAutoOutcome.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import type { FootballScriptInput } from "@/lib/football/scene-input";
import { footballVideoMeta } from "@/lib/football/youtube-meta";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { runUrl } from "./crew";
import { settleEditionVideo, type FootballJob } from "./football-auto-state";
import { readFootballBulletin } from "./football-edition-script";
import { assertFootballClaim } from "./football-edition-store";
import { renderFootballVideo, type FootballVideo } from "./football-render";
import { vieneuSpeak, type FootballSpeak } from "./football-render-voice";
import { ensureRelease, uploadAsset } from "./release";

const LONG_ASSET = "long.mp4";
const THUMBNAIL_ASSET = "thumbnail.jpg";

interface RenderJob extends FootballJob {
  videoId: number;
}

/** QC trượt do kế hoạch cảnh: chạy lại cho đúng kết quả cũ nên khung đóng ngay. */
export class FootballPlanError extends FootballQcError {}

function timedSpeech() {
  const timings: SegmentTiming[] = [];

  const speak: FootballSpeak = async (request) => {
    const part = await vieneuSpeak(request);
    const start = timings.at(-1)?.end ?? 0;
    const cues = part.cues.map((cue) => ({ ...cue, start: start + cue.start, end: start + cue.end }));

    timings.push({ start, end: start + part.seconds, cues });

    return part;
  };

  return { speak, timings };
}

interface RenderFailure {
  error: unknown;
  input: FootballScriptInput;
  timings: SegmentTiming[];
}

function planFault({ error, input, timings }: RenderFailure): unknown {
  const narrated = timings.length === spokenSegments(input.segments).length;
  if (!(error instanceof FootballQcError) || !narrated) {
    return error;
  }

  const scenes = planFootballScenes({ input, timings });
  const planned = footballSceneIssues({ scenes, input });

  return planned.length > 0 ? new FootballPlanError(error.problems) : error;
}

/** Đầu vào dựng hình từ bản tin đã lưu, gồm cả tỉ số giải khác đã xác nhận. */
export function sceneInput({ date, edition, title, segments, picks, results, upcoming, fixtures, confirmed }: FootballBulletinSnapshot): FootballScriptInput {
  return { date, edition, title, segments, stories: picks, results, upcoming, fixtures, confirmedResults: confirmed };
}

async function storeFiles({ claim, videoId, video }: RenderJob & { video: FootballVideo }) {
  await assertFootballClaim(claim);
  const releaseId = await ensureRelease(videoId, false);
  if (!releaseId) {
    throw new Error("Không có release để cất video (cần chạy trên GitHub Actions).");
  }

  await assertFootballClaim(claim);
  const longName = `football-long-${claim.token}.mp4`;
  const longAssetId = await uploadAsset(videoId, releaseId, video.file, longName);

  await assertFootballClaim(claim);
  const thumbnailName = `football-thumbnail-${claim.token}.jpg`;
  const thumbnailId = await uploadAsset(videoId, releaseId, video.thumbnail, thumbnailName);
  if (!longAssetId || !thumbnailId) {
    throw new Error("Chưa cất được video hoặc thumbnail lên release.");
  }

  const chosen = JSON.stringify({ [LONG_ASSET]: longAssetId, [THUMBNAIL_ASSET]: thumbnailId });
  const assets = sql`(${videos.assets} - ${longName}::text) || ${chosen}::jsonb`;

  return { longAssetId, assets };
}

function pendingText({ title, videoId, warnings }: { title: string; videoId: number; warnings: string[] }): string {
  const headline = escapeHtml(title);
  const shown = warnings.slice(0, FOOTBALL_WARNING_LIMIT);
  const lines = shown.map((warning) => `• ${escapeHtml(warning.slice(0, FOOTBALL_WARNING_CHARS))}`);
  const header = `⚠ ${warnings.length} cảnh báo biên tập:`;
  const block = warnings.length > 0 ? [header, ...lines] : [];
  const parts = ["⚽ <b>Video bóng đá chờ duyệt</b>", headline, ...block, `👉 ${WEB_URL}/videos/${videoId}`];

  return parts.join("\n");
}

function ownerApprovalQc(sourceAssetId: number): VideoQc {
  const unscored = QC_CRITERIA.map((criterion) => [criterion, null]);
  const byCriterion = Object.fromEntries(unscored) as VideoQc["byCriterion"];
  const unreviewedByAi = "disabled" as const;

  return {
    score: null, decision: "approval", byCriterion, aiCoverage: 0, rounds: 0, issues: [], machinePass: true, sourceAssetId, aiUnavailable: unreviewedByAi,
  };
}

/**
 * Dựng từ bản tin đã lưu, cất file và thumbnail vào release, viết meta rồi đưa video vào hàng chờ chủ kênh duyệt.
 * @param job - khung đã có kịch bản và video của nó
 * @returns luôn là chờ duyệt; mọi trượt đều ném lỗi
 * @throws FootballQcError khi video không đạt kiểm tra
 */
export async function renderFootballEpisode(job: RenderJob): Promise<FootballAutoOutcome> {
  const { claim, signal, videoId } = job;
  const bulletin = await readFootballBulletin(claim);
  const run = runUrl() ?? null;
  const started = { status: ChapterVideoStatus.Rendering, error: null, runUrl: run };
  await settleEditionVideo({ claim, edition: {}, video: started });
  const dir = footballRenderDir(videoId);
  await mkdir(dir, { recursive: true });
  await pruneFootballRenderDirs(videoId);
  await assertFootballClaim(claim);

  const scriptInput = sceneInput(bulletin);
  const { speak, timings } = timedSpeech();
  const rendering = renderFootballVideo({ input: scriptInput, dir, signal, speak });
  const video = await rendering.catch((error: unknown) => {
    throw planFault({ error, input: scriptInput, timings });
  });
  const { longAssetId, assets } = await storeFiles({ ...job, video });
  const segmentStarts = timings.map((timing) => timing.start);
  const meta = footballVideoMeta({ bulletin, segmentStarts, credits: video.credits });
  const qc = ownerApprovalQc(longAssetId);
  const durationSec = Math.round(video.seconds);

  signal.throwIfAborted();

  const finished = { status: ChapterVideoStatus.AwaitingApproval, meta, qc, durationSec, assets, error: null };
  await settleEditionVideo({ claim, edition: { status: FootballEditionStatus.DONE }, video: finished });
  await discardFootballRenderDir(videoId);
  const warnings = bulletin.warnings ?? [];
  const text = pendingText({ title: meta.title, videoId, warnings });
  await notify(text);

  return FootballAutoOutcome.AWAITING_APPROVAL;
}
