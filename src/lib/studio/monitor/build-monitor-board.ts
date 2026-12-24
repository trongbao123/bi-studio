import { ACTIVE_CHANNELS } from "@/lib/story-flow/channels";
import { canOwnerApprove, QC_REVIEW_ERROR } from "@/lib/video-review";
import { buildRecentFeed } from "./build-recent-feed";
import { buildVerdict } from "./build-verdict";
import { classifyMonitorVideo } from "./classify-monitor-video";
import {
  JOB_PREVIEW_LIMIT, STATE_ORDER, STATUS_AWAITING_APPROVAL, STATUS_FAILED, STATUS_HELD, STATUS_PUBLISHED, STATUS_READY,
  UPLOAD_FAILED, UPLOAD_UPLOADING,
} from "./constants/monitor.constant";
import { describeFault } from "./describe-fault";
import { describeSchedule } from "./describe-schedule";
import { isBrowserAbsent, minutesSince } from "./elapsed";
import { MonitorState } from "./enums/MonitorState.enum";
import type { BrowserPanel, Classification, MonitorBoard, MonitorFacts, MonitorJob, MonitorVideo, VideoTally } from "./monitor.types";

/** Đầu vào ghép trang. */
export interface BoardInput {
  /** Dữ liệu của lượt đọc. */
  facts: MonitorFacts;
  /** Bây giờ. */
  now: Date;
}

interface JudgedVideo {
  video: MonitorVideo;
  classification: Classification;
}

function isFinished({ status, uploadStatus }: MonitorVideo): boolean {
  const isUploading = uploadStatus === UPLOAD_UPLOADING;
  const isPublished = status === STATUS_PUBLISHED && !isUploading;
  const isReady = status === STATUS_READY && !isUploading;

  return isPublished || (isReady && uploadStatus !== UPLOAD_FAILED);
}

function isAwaitingReview(video: MonitorVideo): boolean {
  if (video.status === STATUS_HELD) {
    return video.hasExport;
  }

  if (video.status === STATUS_AWAITING_APPROVAL) {
    return true;
  }

  const isQcHold = video.status === STATUS_FAILED && QC_REVIEW_ERROR.test(video.error ?? "");
  const youtubeVideoId = video.hasYoutube ? String(video.id) : null;

  return isQcHold && canOwnerApprove({ ...video, youtubeVideoId });
}

function isHeldBack({ status, error }: MonitorVideo): boolean {
  const isQcHold = status === STATUS_FAILED && QC_REVIEW_ERROR.test(error ?? "");

  return status === STATUS_HELD || isQcHold;
}

function tally(rows: JudgedVideo[]): VideoTally {
  return { count: rows.length, firstId: rows.at(0)?.video.id ?? null };
}

function toJob({ row: { video, classification }, now }: { row: JudgedVideo; now: Date }): MonitorJob {
  const { id, chapterNumber, title, channel, publishAt, status } = video;
  const schedule = describeSchedule({ publishAt, now });

  return { id, chapterNumber, title, channel, publishAt, status, classification, schedule };
}

const publishTime = ({ publishAt }: MonitorJob) => publishAt?.getTime() ?? Number.MAX_SAFE_INTEGER;

function browserPanel({ facts, now, working }: BoardInput & { working: JudgedVideo[] }): BrowserPanel {
  const { browserSeenAt, writeQueue } = facts;
  const isPresent = !isBrowserAbsent({ browserSeenAt, now });
  const seenMinutes = browserSeenAt ? minutesSince({ since: browserSeenAt, now }) : null;
  const pendingImages = working.reduce((sum, { video }) => sum + (video.webArt ? video.webArt.total - video.webArt.done : 0), 0);
  const pendingTexts = working.filter(({ video }) => video.webText !== null).length;

  return { isPresent, seenMinutes, pendingWrites: writeQueue, pendingImages, pendingTexts };
}

/**
 * Ghép nội dung trang: chia video thành đang làm, hỏng thật, chờ duyệt, bị giữ và cũ.
 * @param input - dữ liệu của lượt đọc và bây giờ
 * @returns nội dung trang
 */
export function buildMonitorBoard({ facts, now }: BoardInput): MonitorBoard {
  const { browserSeenAt, isPaused } = facts;
  const unfinished = facts.videos.filter((video) => !isFinished(video));
  const judged = unfinished.map((video) => ({ video, classification: classifyMonitorVideo({ video, browserSeenAt, now }) }));
  const current = judged.filter(({ classification }) => classification.state !== MonitorState.Old);
  const onDesk = judged.filter(({ video }) => ACTIVE_CHANNELS.includes(video.channel) && video.isLatest);
  const review = onDesk.filter(({ video }) => isAwaitingReview(video));
  const held = onDesk.filter((row) => isHeldBack(row.video) && !review.includes(row));
  const parked = new Set([...review, ...held]);
  const active = current.filter((row) => !parked.has(row));
  const broken = active.filter(({ classification }) => classification.state === MonitorState.Broken);
  const working = active.filter(({ classification }) => classification.state !== MonitorState.Broken);
  const jobs = working.map((row) => toJob({ row, now })).toSorted((left, right) => {
    const stateGap = STATE_ORDER[left.classification.state] - STATE_ORDER[right.classification.state];

    return stateGap || publishTime(left) - publishTime(right);
  });
  const faults = broken.map(describeFault);
  const browser = browserPanel({ facts, now, working });
  const verdict = buildVerdict({ isPaused, faults, jobs, browser });
  const oldCount = judged.filter((row) => row.classification.state === MonitorState.Old && !parked.has(row)).length;
  const feed = buildRecentFeed(facts);

  const preview = jobs.slice(0, JOB_PREVIEW_LIMIT);
  const reviewTally = tally(review);
  const heldTally = tally(held);

  return { verdict, jobs: preview, jobTotal: jobs.length, faults, oldCount, review: reviewTally, held: heldTally, feed, browser };
}
