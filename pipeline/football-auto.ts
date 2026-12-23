import { studioAiPaused } from "@/lib/ai/studio-pause";
import { FootballAutoOutcome } from "@/lib/football/enums/FootballAutoOutcome.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import { escapeHtml, notify, notifyDelivered } from "@/lib/notify";
import { loadSecrets } from "@/lib/secrets";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { FootballPlanError, renderFootballEpisode } from "./football-auto-render";
import { sendFootballNoticeOnce } from "./football-edition-notices";
import { discardFootballRenderDir } from "./football-render-cache";
import { settleEditionVideo, type FootballJob } from "./football-auto-state";
import { writeFootballEpisode } from "./football-auto-write";
import { missingFootballPrompts } from "./football-due";
import { beginFootballEdition } from "./football-edition";
import { withFootballHeartbeat } from "./football-edition-heartbeat";
import { readFootballSeries } from "./football-edition-ledger";
import { assertFootballClaim, type FootballClaim } from "./football-edition-store";
import { expireFootballEditions, failAbandonedRenders, holdExpiredVideos } from "./football-edition-sweep";
import { FootballQcError } from "./football-qc-error";

const REASON_MAX_CHARS = 500;
const MANUAL_FLAG = "manual";

/** Một lượt chạy. */
export interface FootballAutoOptions {
  /** Bộ bóng đá. */
  seriesId: number;
  /** Chủ kênh chạy tay: làm cả khi bộ đang tắt tự chạy. */
  manual?: boolean;
}

async function produce(job: FootballJob): Promise<FootballAutoOutcome> {
  const stored = job.claim.record.videoId;
  if (stored !== null) {
    return renderFootballEpisode({ ...job, videoId: stored });
  }

  const { outcome, videoId } = await writeFootballEpisode(job);
  if (videoId === null) {
    const stoppedOutcome = outcome ?? FootballAutoOutcome.IDLE;

    return stoppedOutcome;
  }

  return renderFootballEpisode({ ...job, videoId });
}

async function blockedOutcome(seriesId: number): Promise<FootballAutoOutcome | null> {
  if (await studioAiPaused()) {
    return FootballAutoOutcome.PAUSED;
  }

  const owner = await readFootballSeries(seriesId);
  if (owner?.channel !== FOOTBALL_CHANNEL_KEY) {
    return FootballAutoOutcome.IDLE;
  }

  const missing = await missingFootballPrompts(seriesId);

  return missing ? FootballAutoOutcome.PROMPTS_MISSING : null;
}

async function abandon({ claim, error }: { claim: FootballClaim; error: unknown }): Promise<FootballAutoOutcome> {
  console.warn(`⚠ Dừng khung ${claim.key}: không còn quyền ghi`, error);
  const { seriesId } = claim;
  await expireFootballEditions(seriesId);
  await holdExpiredVideos(seriesId);
  await failAbandonedRenders(seriesId);

  return FootballAutoOutcome.LOST;
}

async function settleFailure({ claim, error }: { claim: FootballClaim; error: unknown }): Promise<FootballAutoOutcome> {
  try {
    await assertFootballClaim(claim);
  } catch (lost) {
    const why = lost instanceof Error ? lost.message : lost;
    console.warn(why);

    return abandon({ claim, error });
  }

  const message = error instanceof Error ? error.message : String(error);
  const reason = message.slice(0, REASON_MAX_CHARS);
  const hopeless = error instanceof FootballPlanError;
  const status = hopeless ? FootballEditionStatus.SKIPPED : FootballEditionStatus.FAILED;
  const videoId = await settleEditionVideo({ claim, edition: { status, reason }, video: { status: ChapterVideoStatus.Failed, error: reason } });

  if (!(error instanceof FootballQcError)) {
    throw error;
  }

  const detail = escapeHtml(reason);
  const text = `⚠️ Video bóng đá trượt kiểm tra, không vào hàng duyệt (${claim.slot.date}):\n${detail}`;
  if (!hopeless) {
    await notify(text);

    return FootballAutoOutcome.QC_FAILED;
  }

  await sendFootballNoticeOnce({ key: claim.key, text, notify: notifyDelivered });
  if (videoId) {
    await discardFootballRenderDir(videoId);
  }

  return FootballAutoOutcome.QC_FAILED;
}

async function runClaimed(claim: FootballClaim): Promise<FootballAutoOutcome> {
  try {
    const work = (signal: AbortSignal) => produce({ claim, signal });
    const outcome = await withFootballHeartbeat({ claim, work });

    return outcome;
  } catch (error) {
    return settleFailure({ claim, error });
  }
}

/**
 * Làm trọn khung đang mở của bộ bóng đá trong một job, một claim: giữ khung, gom tin, viết và soát, lưu, dựng, cất
 * release rồi chờ chủ kênh duyệt. Khung đã có kịch bản thì dựng từ bản tin đã lưu.
 * @param options - bộ và cờ chạy tay
 * @returns kết cục của lượt
 * @throws Error khi một bước hỏng mà job vẫn giữ khung (khung đã được ghi `failed` để nhịp sau thử lại)
 */
export async function footballAuto({ seriesId, manual = false }: FootballAutoOptions): Promise<FootballAutoOutcome> {
  await loadSecrets(true);
  const blocked = await blockedOutcome(seriesId);
  if (blocked) {
    return blocked;
  }

  const { claim } = await beginFootballEdition({ seriesId, manual });

  const outcome = claim ? runClaimed(claim) : FootballAutoOutcome.IDLE;

  return outcome;
}

/**
 * Lệnh CLI `footballauto:<seriesId>[:manual]`.
 * @param argument - cả lệnh
 * @returns kết cục của lượt, cũng được in ra log
 */
export async function footballAutoCommand(argument: string): Promise<FootballAutoOutcome> {
  const [, id, flag] = argument.split(":");
  const manual = flag === MANUAL_FLAG;
  const seriesId = Number(id);
  const outcome = await footballAuto({ seriesId, manual });
  console.log(`footballauto:${id} → ${outcome}`);

  return outcome;
}
