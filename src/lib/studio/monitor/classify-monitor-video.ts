import { classifyVideoError } from "@/app/videos/video-error";
import { normalizeProgress, type StepProgress, type VideoProgress } from "@/lib/flow/progress";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/channels";
import { QC_REVIEW_ERROR } from "@/lib/video-review";
import { WEB_ARTIST_PENDING_MESSAGE } from "@/lib/web-artist/constants/web-artist.constant";
import {
  CHAT_LIMIT_PATTERN, HEARTBEAT_DEAD_MINUTES, IMAGE_FAIL_ATTEMPTS, JOIN_SLOW_MINUTES, QUEUE_SLOW_MINUTES, STAGE_SLOW_MINUTES,
  STAGE_STEPS, STATUS_FAILED, STATUS_QUEUED, STATUS_RENDERING, UPLOAD_FAILED, UPLOAD_STUCK_MINUTES, UPLOAD_UPLOADING,
} from "./constants/monitor.constant";
import { isBrowserAbsent, minutesSince } from "./elapsed";
import { MonitorStage } from "./enums/MonitorStage.enum";
import { MonitorState } from "./enums/MonitorState.enum";
import { NeedKind } from "./enums/NeedKind.enum";
import { estimatePaceEta, estimateStepEta, type StepCount } from "./estimate-eta";
import type { Classification, MonitorVideo, WebArtFacts } from "./monitor.types";

/** Đầu vào phân loại một video. */
export interface ClassifyInput {
  /** Video. */
  video: MonitorVideo;
  /** Lần cuối Chrome hỏi việc. */
  browserSeenAt: Date | null;
  /** Bây giờ. */
  now: Date;
}

interface ClassifyContext extends ClassifyInput {
  steps: VideoProgress["steps"];
}

interface StageStep {
  stage: MonitorStage;
  progress: StepProgress;
}

const IN_PROGRESS_STATUSES: readonly MonitorVideo["status"][] = [STATUS_QUEUED, STATUS_RENDERING];

const STEP_RUNNING: StepProgress["state"] = "run";

const STEP_FAILED: StepProgress["state"] = "error";

const FINISHED_STATES: readonly (StepProgress["state"] | undefined)[] = ["done", "skip"];

const QUOTA_ERROR_IDS: readonly string[] = ["ai-quota", "image-quota"];

function classified(patch: Partial<Classification> & Pick<Classification, "state" | "stage">): Classification {
  const defaults = { done: null, total: null, isJoining: false, etaMinutes: null, need: null, idleMinutes: 0, isMachineDead: false, isWaitingQuota: false };

  return { ...defaults, ...patch };
}

function isOldVideo(video: MonitorVideo): boolean {
  const isActiveChannel = ACTIVE_CHANNELS.includes(video.channel);

  const isAbandoned = !isActiveChannel || !video.isSeriesRunning || !video.isLatest;
  const hasBrowserWork = video.webText !== null || (video.webArt !== null && video.webArt.done < video.webArt.total);
  const isBrowserTurn = video.status === STATUS_QUEUED && hasBrowserWork;
  const isMachineTurn = video.status === STATUS_RENDERING || video.uploadStatus === UPLOAD_UPLOADING;
  const isWorking = isBrowserTurn || isMachineTurn;

  return isAbandoned && !isWorking;
}

function stepsIn({ steps, state }: { steps: VideoProgress["steps"]; state: StepProgress["state"] }): StageStep[] {
  const toStageStep = ({ step, stage }: (typeof STAGE_STEPS)[number]): StageStep[] => {
    const progress = steps[step];

    return progress?.state === state ? [{ stage, progress }] : [];
  };

  return STAGE_STEPS.flatMap(toStageStep);
}

function countOf(progress: StepProgress | undefined): StepCount | null {
  const parts = [progress?.long, progress?.short].filter((part) => part !== undefined);
  const total = parts.reduce((sum, part) => sum + part.total, 0);
  if (total === 0) {
    return null;
  }

  const done = parts.reduce((sum, part) => sum + part.done, 0);

  return { done, total };
}

function activeStep(steps: VideoProgress["steps"]): { stage: MonitorStage; progress?: StepProgress } {
  const running = stepsIn({ steps, state: STEP_RUNNING });
  const hasWork = ({ progress }: StageStep) => {
    const count = countOf(progress);

    return !count || count.done < count.total;
  };
  const chosen = running.find(hasWork) ?? running.at(-1);
  if (chosen) {
    return chosen;
  }

  const isUnfinished = ({ step }: (typeof STAGE_STEPS)[number]) => !FINISHED_STATES.includes(steps[step]?.state);
  const unfinished = STAGE_STEPS.find(isUnfinished);

  return { stage: unfinished?.stage ?? MonitorStage.Video };
}

function lastMovement({ steps, video }: ClassifyContext): Date {
  const texts = stepsIn({ steps, state: STEP_RUNNING }).flatMap(({ progress }) => [progress.log.at(-1)?.at, progress.tickAt]);
  const times = texts.map((text) => Date.parse(text ?? "")).filter((time) => !Number.isNaN(time));
  if (times.length === 0) {
    return video.updatedAt;
  }

  const latestMs = Math.max(...times);

  return new Date(latestMs);
}

function classifyRendering(context: ClassifyContext): Classification {
  const { video, steps, now } = context;
  const failed = stepsIn({ steps, state: STEP_FAILED }).at(0);
  if (failed) {
    return classified({ state: MonitorState.Broken, stage: failed.stage });
  }

  const { stage, progress } = activeStep(steps);
  const heartbeatAge = minutesSince({ since: video.updatedAt, now });
  if (!video.isHeartbeatFree && heartbeatAge > HEARTBEAT_DEAD_MINUTES) {
    return classified({ state: MonitorState.Broken, stage, idleMinutes: heartbeatAge, isMachineDead: true });
  }

  const count = countOf(progress);
  const isJoining = stage === MonitorStage.Video && (!count || count.done >= count.total);
  const slowAfter = isJoining ? JOIN_SLOW_MINUTES : STAGE_SLOW_MINUTES[stage];
  const since = lastMovement(context);
  const idleMinutes = minutesSince({ since, now });
  const state = idleMinutes > slowAfter ? MonitorState.Slow : MonitorState.Running;
  const startedAt = progress?.startedAt;
  const etaMinutes = estimateStepEta({ count, startedAt, now });
  const done = count?.done ?? null;
  const total = count?.total ?? null;

  return classified({ state, stage, idleMinutes, isJoining, etaMinutes, done, total });
}

function artNeed(art: WebArtFacts | null): NeedKind | null {
  if (!art) {
    return null;
  }

  if (CHAT_LIMIT_PATTERN.test(art.lastError)) {
    return NeedKind.ChatLimit;
  }

  return art.attempts >= IMAGE_FAIL_ATTEMPTS ? NeedKind.ImageFailing : null;
}

function classifyArtWait({ video, browserSeenAt, now }: ClassifyContext): Classification {
  const art = video.webArt;
  const waitingSince = art?.pendingSince ?? video.updatedAt;
  const counts = { stage: MonitorStage.Art, done: art?.done ?? null, total: art?.total ?? null };
  if (isBrowserAbsent({ browserSeenAt, now })) {
    const since = browserSeenAt ?? waitingSince;
    const idleMinutes = minutesSince({ since, now });

    return classified({ ...counts, state: MonitorState.NeedsOwner, need: NeedKind.Chrome, idleMinutes });
  }

  const lastDone = art?.doneAt.toSorted((left, right) => right.getTime() - left.getTime()).at(0);
  const since = lastDone ?? waitingSince;
  const idleMinutes = minutesSince({ since, now });
  const need = artNeed(art);
  if (need) {
    return classified({ ...counts, state: MonitorState.NeedsOwner, need, idleMinutes });
  }

  const state = idleMinutes > STAGE_SLOW_MINUTES[MonitorStage.Art] ? MonitorState.Slow : MonitorState.Waiting;
  const etaMinutes = art ? estimatePaceEta({ doneAt: art.doneAt, remaining: art.total - art.done }) : null;

  return classified({ ...counts, state, idleMinutes, etaMinutes });
}

function classifyTextWait({ video, browserSeenAt, now }: ClassifyContext): Classification {
  const stage = MonitorStage.Title;
  const since = video.webText?.activityAt ?? video.updatedAt;
  const idleMinutes = minutesSince({ since, now });
  if (isBrowserAbsent({ browserSeenAt, now })) {
    return classified({ stage, idleMinutes, state: MonitorState.NeedsOwner, need: NeedKind.Chrome });
  }

  const state = idleMinutes > STAGE_SLOW_MINUTES[stage] ? MonitorState.Slow : MonitorState.Waiting;

  return classified({ stage, idleMinutes, state });
}

function classifyQueued(context: ClassifyContext): Classification {
  const { video, now } = context;
  const art = video.webArt;
  const hasPendingArt = art !== null && art.done < art.total;
  const isArtMessage = video.error?.startsWith(WEB_ARTIST_PENDING_MESSAGE) ?? false;
  if (hasPendingArt || isArtMessage) {
    return classifyArtWait(context);
  }

  if (video.webText) {
    return classifyTextWait(context);
  }

  const stage = MonitorStage.Title;
  const idleMinutes = minutesSince({ since: video.updatedAt, now });
  const { id: errorId } = classifyVideoError(video.error ?? "");
  const isWaitingQuota = QUOTA_ERROR_IDS.includes(errorId);
  const isLong = idleMinutes > QUEUE_SLOW_MINUTES && !isWaitingQuota;
  const state = isLong ? MonitorState.Slow : MonitorState.Waiting;

  return classified({ stage, state, idleMinutes, isWaitingQuota });
}

function classifyFailed({ video, steps }: ClassifyContext): Classification {
  if (QC_REVIEW_ERROR.test(video.error ?? "")) {
    return classified({ state: MonitorState.Waiting, stage: MonitorStage.Publish });
  }

  const failed = stepsIn({ steps, state: STEP_FAILED }).at(0);
  const stage = failed?.stage ?? activeStep(steps).stage;

  return classified({ state: MonitorState.Broken, stage });
}

function classifyUploading({ video, now }: ClassifyContext): Classification {
  const idleMinutes = minutesSince({ since: video.updatedAt, now });
  const state = idleMinutes > UPLOAD_STUCK_MINUTES ? MonitorState.Broken : MonitorState.Running;

  return classified({ state, stage: MonitorStage.Publish, idleMinutes });
}

/**
 * Trạng thái và chặng của một video theo bảng luật của spec UI-MONITOR; video cũ đứng trước mọi luật khác.
 * @param sighting - video, mốc Chrome, bây giờ
 * @returns phân loại
 */
export function classifyMonitorVideo(sighting: ClassifyInput): Classification {
  const { video } = sighting;
  const context = { ...sighting, steps: normalizeProgress(video.progress).steps };
  const isInProgress = IN_PROGRESS_STATUSES.includes(video.status);

  if (isOldVideo(video)) {
    return classified({ state: MonitorState.Old, stage: activeStep(context.steps).stage });
  }

  if (video.uploadStatus === UPLOAD_FAILED && !isInProgress) {
    return classified({ state: MonitorState.Broken, stage: MonitorStage.Publish });
  }

  if (video.uploadStatus === UPLOAD_UPLOADING) {
    return classifyUploading(context);
  }

  if (video.status === STATUS_FAILED) {
    return classifyFailed(context);
  }

  if (video.status === STATUS_RENDERING) {
    return classifyRendering(context);
  }

  if (video.status === STATUS_QUEUED) {
    return classifyQueued(context);
  }

  return classified({ state: MonitorState.Waiting, stage: MonitorStage.Publish });
}
