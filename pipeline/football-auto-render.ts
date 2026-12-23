import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { VideoQc } from "@/db/schema";
import { QC_CRITERIA } from "@/lib/crew/qc-types";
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

function timedSpeech() {
  const segmentStarts: number[] = [];
  let spokenSeconds = 0;

  const speak: FootballSpeak = async (request) => {
    const part = await vieneuSpeak(request);

    segmentStarts.push(spokenSeconds);
    spokenSeconds += part.seconds;

    return part;
  };

  return { speak, segmentStarts };
}

function sceneInput({ date, edition, title, segments, picks, results, upcoming, fixtures }: FootballBulletinSnapshot): FootballScriptInput {
  return { date, edition, title, segments, stories: picks, results, upcoming, fixtures };
}

async function storeFiles({ claim, videoId, video }: RenderJob & { video: FootballVideo }): Promise<number> {
  await assertFootballClaim(claim);
  const releaseId = await ensureRelease(videoId, false);
  if (!releaseId) {
    throw new Error("Không có release để cất video (cần chạy trên GitHub Actions).");
  }

  await assertFootballClaim(claim);
  const longAssetId = await uploadAsset(videoId, releaseId, video.file, LONG_ASSET);

  await assertFootballClaim(claim);
  const thumbnailId = await uploadAsset(videoId, releaseId, video.thumbnail, THUMBNAIL_ASSET);
  if (!longAssetId || !thumbnailId) {
    throw new Error("Chưa cất được video hoặc thumbnail lên release.");
  }

  return longAssetId;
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
  const dir = path.resolve(".render", `football-${videoId}`);
  await mkdir(dir, { recursive: true });
  await assertFootballClaim(claim);

  const scriptInput = sceneInput(bulletin);
  const { speak, segmentStarts } = timedSpeech();
  const video = await renderFootballVideo({ input: scriptInput, dir, signal, speak });
  const longAssetId = await storeFiles({ ...job, video });
  const meta = footballVideoMeta({ bulletin, segmentStarts, credits: video.credits });
  const qc = ownerApprovalQc(longAssetId);
  const durationSec = Math.round(video.seconds);

  signal.throwIfAborted();

  const finished = { status: ChapterVideoStatus.AwaitingApproval, meta, qc, durationSec, error: null };
  await settleEditionVideo({ claim, edition: { status: FootballEditionStatus.DONE }, video: finished });
  const headline = escapeHtml(meta.title);
  await notify(`⚽ <b>Video bóng đá chờ duyệt</b>\n${headline}\n👉 ${WEB_URL}/videos/${videoId}`);

  return FootballAutoOutcome.AWAITING_APPROVAL;
}
