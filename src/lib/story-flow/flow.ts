import { classifyVideoError } from "@/app/videos/video-error";
import type { Chapter, Video } from "@/db/schema";
import { failureBeforeHold, isMetadataHoldError } from "@/lib/story/metadata-hold";
import { QC_REVIEW_ERROR } from "@/lib/video-review";
import { WEB_ARTIST_STATE_LABEL, WEB_ARTIST_USER_HINT } from "@/lib/web-artist/constants/web-artist.constant";
import { WEB_TEXT_STATE_LABEL, WEB_TEXT_STEP_LABELS, WEB_TEXT_UNCLAIMED_LABEL, WEB_TEXT_USER_HINT } from "@/lib/web-text/constants/web-text.constant";
import type { WebTextWait } from "@/lib/web-text/records";
import type { WebArtProgress } from "@/lib/web-artist/web-artist";
import { StageState } from "./enums/StageState.enum";
import { StoryStage } from "./enums/StoryStage.enum";
import { Urgency } from "./enums/Urgency.enum";
import { VideoPhase } from "./enums/VideoPhase.enum";

/** Thứ tự sáu bước vòng đời. */
export const STORY_STAGES: readonly StoryStage[] = [
  StoryStage.Outline, StoryStage.Write, StoryStage.ReviewStory, StoryStage.Render, StoryStage.ReviewVideo, StoryStage.Publish,
];

/** Tên bước hiện trên đầu cột. */
export const STAGE_LABELS: Record<StoryStage, string> = {
  [StoryStage.Outline]: "Dàn ý",
  [StoryStage.Write]: "Viết truyện",
  [StoryStage.ReviewStory]: "Duyệt truyện",
  [StoryStage.Render]: "Dựng video",
  [StoryStage.ReviewVideo]: "Duyệt video",
  [StoryStage.Publish]: "Đăng YouTube",
};

/** Mã phân loại lỗi đăng nhập AI hết phiên (xem `classifyVideoError`). */
const AI_AUTH_ERROR = "ai-auth";

/** Trang cài đặt AI, nơi đăng nhập lại các tài khoản AI. */
const AI_SETTINGS_HREF = "/settings/ai";

/** Giai đoạn hiển thị theo trạng thái video trong DB. */
const PHASE_BY_STATUS: Record<Video["status"], VideoPhase> = {
  queued: VideoPhase.Rendering,
  rendering: VideoPhase.Rendering,
  failed: VideoPhase.Failed,
  awaiting_approval: VideoPhase.Review,
  held: VideoPhase.Review,
  ready: VideoPhase.Scheduled,
  published: VideoPhase.Published,
};

/** Trạng thái chương đã được chủ kênh duyệt. */
const IS_APPROVED_CHAPTER: Record<Chapter["status"], boolean> = { outline: false, draft: false, approved: true };

/** Trạng thái đăng YouTube bị lỗi. */
const IS_UPLOAD_FAILED: Record<Video["uploadStatus"], boolean> = { none: false, uploading: false, scheduled: false, failed: true };

/** Neo tới ô sửa chương bị giữ trên trang chương. */
const HELD_EDIT_ANCHOR = "#edit-held";

/** Địa chỉ xem video trên YouTube. */
const YOUTUBE_WATCH = "https://www.youtube.com/watch?v=";

/** Video của chương, chỉ các trường quyết định bước. */
export type StoryFlowVideo = Pick<Video, "id" | "status" | "uploadStatus" | "error" | "uploadError" | "youtubeVideoId" | "publishAt"> & {
  /** Đã có file video dài dựng xong (`assets["long.mp4"]`). */
  hasExport: boolean;
  /** Tiến độ vẽ ảnh trên trình duyệt; null hoặc vắng khi video không có hàng vẽ. */
  webArt?: WebArtProgress | null;
  /** Bước chữ đang chờ trình duyệt; null hoặc vắng khi không chờ. */
  webText?: WebTextWait | null;
};

/** Đầu vào để suy ra chương đang ở bước nào. */
export interface StoryFlowInput {
  /** Chương. */
  chapterId: number;
  /** Trạng thái chương. */
  chapterStatus: Chapter["status"];
  /** Chương đã có chữ truyện. */
  hasContent: boolean;
  /** Video mới nhất của chương, null khi chưa dựng. */
  video: StoryFlowVideo | null;
  /** Extension đang viết chương này trên web. */
  isWebWriting: boolean;
  /** Bây giờ. */
  now: Date;
}

/** Nút việc tiếp theo của chương. */
export interface StoryAction {
  /** Động từ trên nút. */
  label: string;
  /** Trang nút mở. */
  href: string;
}

/** Chương đang ở đâu trong vòng đời và chủ kênh cần làm gì. */
export interface StoryFlow {
  /** Bước đang dừng (bước cuối khi đã đăng). */
  stage: StoryStage;
  /** Tình trạng bước đang dừng. */
  state: StageState;
  /** Chữ trên ô bước đang dừng ("Chờ duyệt", "Bị dừng"…). */
  stateLabel: string;
  /** Một câu lý do bằng lời thường, không chữ kỹ thuật. */
  reason: string;
  /** Nút việc tiếp theo; null khi máy đang làm. */
  action: StoryAction | null;
  /** Nhóm độ gấp. */
  urgency: Urgency;
  /** Đã qua giờ hẹn đăng mà chưa đăng. */
  isOverdue: boolean;
  /** Các bước đã xong trước bước đang dừng. */
  doneStages: StoryStage[];
  /** Video đang chờ extension vẽ ảnh trên trình duyệt. */
  waitingForWebArt: boolean;
  /** Video đang chờ tiêu đề, mô tả từ trình duyệt; vắng khi không chờ. */
  waitingForWebText?: boolean;
  /** Giờ hẹn đăng, null khi chưa hẹn. */
  publishAt: Date | null;
}

/** Phần riêng của từng trường hợp; phần chung (bước đã xong, quá hẹn) tính sau. */
type FlowCore = Pick<StoryFlow, "stage" | "state" | "stateLabel" | "reason" | "action" | "urgency"> & Partial<Pick<StoryFlow, "waitingForWebArt" | "waitingForWebText">>;

/**
 * Trang một video.
 * @param videoId - video
 * @returns đường dẫn
 */
export function videoHref(videoId: number): string {
  return `/videos/${videoId}`;
}

/**
 * Trang đọc và sửa một chương.
 * @param chapterId - chương
 * @returns đường dẫn
 */
export function chapterHref(chapterId: number): string {
  return `/chapters/${chapterId}`;
}

/**
 * Bước khi chương chưa có video.
 * @param chapterFlow - đầu vào
 * @returns phần riêng của trường hợp
 */
function flowWithoutVideo(chapterFlow: StoryFlowInput): FlowCore {
  const write = { label: "Viết ngay", href: chapterHref(chapterFlow.chapterId) };

  if (IS_APPROVED_CHAPTER[chapterFlow.chapterStatus]) {
    return { stage: StoryStage.Render, state: StageState.Running, stateLabel: "Chờ dựng", reason: "Truyện đã duyệt, máy sẽ dựng ở lượt chạy kế tiếp.", action: null, urgency: Urgency.Machine };
  }

  if (chapterFlow.hasContent) {
    const review = { label: "Đọc và duyệt", href: chapterHref(chapterFlow.chapterId) };
    return { stage: StoryStage.ReviewStory, state: StageState.Waiting, stateLabel: "Chờ duyệt", reason: "Truyện đã viết xong. Bạn duyệt thì máy dựng video.", action: review, urgency: Urgency.Yours };
  }

  if (chapterFlow.isWebWriting) {
    return { stage: StoryStage.Write, state: StageState.Running, stateLabel: "Đang viết", reason: "Extension đang viết truyện trên web.", action: null, urgency: Urgency.Machine };
  }

  return { stage: StoryStage.Write, state: StageState.Todo, stateLabel: "Chờ viết", reason: "Dàn ý đã xong, máy hoặc extension sẽ viết.", action: write, urgency: Urgency.Machine };
}

/**
 * Bước khi dựng video bị lỗi: lý do bằng lời, lỗi hết phiên AI thì nút đăng nhập lại.
 * @param video - video lỗi
 * @returns phần riêng của trường hợp
 */
function flowForFailedRender(video: StoryFlowVideo): FlowCore {
  const problem = classifyVideoError(video.error ?? "");
  const isLoginExpired = problem.id === AI_AUTH_ERROR;
  const providerName = problem.label.split(" ")[0];
  const action = isLoginExpired
    ? { label: `Đăng nhập lại ${providerName}`, href: AI_SETTINGS_HREF }
    : { label: "Xem lỗi", href: videoHref(video.id) };
  const reason = isLoginExpired ? `Máy dựng bị đăng xuất khỏi ${providerName}. Đăng nhập lại là máy dựng tiếp.` : `${problem.label}. ${problem.fix}.`;

  return { stage: StoryStage.Render, state: StageState.Blocked, stateLabel: "Bị dừng", reason, action, urgency: Urgency.Urgent };
}

/**
 * Lý do video chờ duyệt, bằng lời thường.
 * @param video - video chờ duyệt
 * @returns câu lý do
 */
function reviewReason(video: StoryFlowVideo): string {
  const failure = failureBeforeHold(video.error);
  if (failure) {
    return `Lượt sửa chưa chạy được: ${failure}. Tiêu đề/mô tả/thẻ cũng chưa đạt kiểm định.`;
  }

  if (isMetadataHoldError(video.error)) {
    return "Tiêu đề/mô tả/thẻ chưa đạt kiểm định, cần bạn xem trước khi đăng.";
  }

  const isHeldByQc = QC_REVIEW_ERROR.test(video.error ?? "");

  return isHeldByQc ? "Máy QC giữ lại, cần bạn xem trước khi đăng." : "Video đã dựng xong, chờ bạn xem và duyệt.";
}

/**
 * Bước khi video đã đăng.
 * @param video - video
 * @returns phần riêng của trường hợp
 */
function flowForPublished(video: StoryFlowVideo): FlowCore {
  const watch = video.youtubeVideoId ? { label: "Mở trên YouTube", href: `${YOUTUBE_WATCH}${video.youtubeVideoId}` } : null;

  return { stage: StoryStage.Publish, state: StageState.Done, stateLabel: "Đã đăng", reason: "Đã đăng lên YouTube.", action: watch, urgency: Urgency.Done };
}

/**
 * Bước khi đăng YouTube bị lỗi.
 * @param video - video
 * @returns phần riêng của trường hợp
 */
function flowForFailedUpload(video: StoryFlowVideo): FlowCore {
  const problem = classifyVideoError(video.uploadError ?? "");
  const reason = `${problem.label}. ${problem.fix}.`;
  const action = { label: "Xem lỗi", href: videoHref(video.id) };

  return { stage: StoryStage.Publish, state: StageState.Blocked, stateLabel: "Đăng lỗi", reason, action, urgency: Urgency.Urgent };
}

/**
 * Bước khi video chờ chủ kênh duyệt; quá giờ hẹn đăng thì gấp.
 * @param video - video
 * @param isOverdue - đã quá giờ hẹn đăng
 * @param chapterId - chương của video
 * @returns phần riêng của trường hợp
 */
function flowForReview(video: StoryFlowVideo, isOverdue: boolean, chapterId: number): FlowCore {
  const urgency = isOverdue ? Urgency.Urgent : Urgency.Yours;
  const action = { label: "Xem và duyệt", href: videoHref(video.id) };

  if (!video.hasExport) {
    return flowForHeldWithoutExport(chapterId, urgency);
  }

  return { stage: StoryStage.ReviewVideo, state: StageState.Waiting, stateLabel: "Chờ duyệt", reason: reviewReason(video), action, urgency };
}

/**
 * Video bị giữ khi chưa dựng xong (thường do kịch bản bị chặn): phải sửa chương rồi dựng lại.
 * @param chapterId - chương của video
 * @param urgency - độ gấp theo giờ hẹn
 * @returns phần riêng của trường hợp
 */
function flowForHeldWithoutExport(chapterId: number, urgency: Urgency): FlowCore {
  const action = { label: "Sửa chương và dựng lại", href: `${chapterHref(chapterId)}${HELD_EDIT_ANCHOR}` };
  const reason = "Kịch bản bị giữ lại trước khi dựng video. Sửa chương rồi máy dựng lại.";

  return { stage: StoryStage.Render, state: StageState.Waiting, stateLabel: "Cần sửa", reason, action, urgency };
}

/**
 * Bước khi video đang xếp hàng dựng: còn ảnh chờ extension vẽ thì việc nằm ở chủ kênh (mở extension), còn lại là việc của máy.
 * @param video - video đang dựng
 * @returns phần riêng của trường hợp
 */
function flowForRendering(video: StoryFlowVideo): FlowCore {
  if (video.webText) {
    return flowForWebText(video.id, video.webText);
  }

  const progress = video.webArt;
  if (!progress || progress.done >= progress.total) {
    return RENDERING_FLOW;
  }

  const reason = `Đã có ${progress.done}/${progress.total} ảnh. ${WEB_ARTIST_USER_HINT}`;
  const action = { label: "Xem tiến độ vẽ", href: videoHref(video.id) };

  return { stage: StoryStage.Render, state: StageState.Waiting, stateLabel: WEB_ARTIST_STATE_LABEL, reason, action, urgency: Urgency.Yours, waitingForWebArt: true };
}

/**
 * Bước khi video còn chờ chữ: nêu lượt đang chờ, lỗi gần nhất và nhắc mở Chrome.
 * @param videoId - video
 * @param wait - bước đang chờ
 * @returns phần riêng của trường hợp
 */
function flowForWebText(videoId: number, { step, job, lastError }: WebTextWait): FlowCore {
  const task = WEB_TEXT_STEP_LABELS[job] ?? WEB_TEXT_UNCLAIMED_LABEL;
  const problem = lastError ? ` Lỗi gần nhất: ${lastError}` : "";
  const reason = `Đang chờ ChatGPT ${task} (lượt ${step}). ${WEB_TEXT_USER_HINT}${problem}`;
  const action = { label: "Xem video", href: videoHref(videoId) };

  return { stage: StoryStage.Render, state: StageState.Waiting, stateLabel: WEB_TEXT_STATE_LABEL, reason, action, urgency: Urgency.Yours, waitingForWebText: true };
}

/** Bước khi máy đang dựng. */
const RENDERING_FLOW: FlowCore = {
  stage: StoryStage.Render, state: StageState.Running, stateLabel: "Đang dựng", reason: "Máy đang dựng video (ảnh, giọng, ghép).", action: null, urgency: Urgency.Machine,
};

/** Bước khi đã duyệt, chờ máy đăng. */
const SCHEDULED_FLOW: FlowCore = {
  stage: StoryStage.Publish, state: StageState.Running, stateLabel: "Chờ đăng", reason: "Đã duyệt, máy sẽ đăng đúng giờ hẹn.", action: null, urgency: Urgency.Machine,
};

/**
 * Giai đoạn hiển thị của video theo trạng thái DB; video failed vì QC chờ chủ kênh duyệt tính là chờ duyệt.
 * @remarks Mã YouTube KHÔNG nghĩa là đã đăng: bước giữ lại của pipeline để video riêng tư mà vẫn giữ mã.
 * @param video - video
 * @returns giai đoạn
 */
export function videoPhaseOf(video: StoryFlowVideo): VideoPhase {
  const phase = PHASE_BY_STATUS[video.status];
  const isQcApprovalWait = phase === VideoPhase.Failed && QC_REVIEW_ERROR.test(video.error ?? "");

  return isQcApprovalWait ? VideoPhase.Review : phase;
}

/**
 * Bước khi chương đã có video.
 * @param video - video mới nhất
 * @param isOverdue - đã quá giờ hẹn đăng
 * @param chapterId - chương của video
 * @returns phần riêng của trường hợp
 */
function flowWithVideo(video: StoryFlowVideo, isOverdue: boolean, chapterId: number): FlowCore {
  const phase = videoPhaseOf(video);
  const isUploadBroken = phase !== VideoPhase.Published && IS_UPLOAD_FAILED[video.uploadStatus];
  if (isUploadBroken) {
    return flowForFailedUpload(video);
  }

  const flowByPhase: Record<VideoPhase, () => FlowCore> = {
    [VideoPhase.Published]: () => flowForPublished(video),
    [VideoPhase.Failed]: () => flowForFailedRender(video),
    [VideoPhase.Review]: () => flowForReview(video, isOverdue, chapterId),
    [VideoPhase.Scheduled]: () => SCHEDULED_FLOW,
    [VideoPhase.Rendering]: () => flowForRendering(video),
  };

  return flowByPhase[phase]();
}

/**
 * Suy ra chương đang ở bước nào trong 6 bước, vì sao dừng và nút làm tiếp.
 * @param chapterFlow - chương, video mới nhất và bây giờ
 * @returns vòng đời của chương
 */
export function describeStoryFlow(chapterFlow: StoryFlowInput): StoryFlow {
  const { video, now } = chapterFlow;
  const publishAt = video?.publishAt ?? null;
  const isPublished = video ? videoPhaseOf(video) === VideoPhase.Published : false;
  const isOverdue = Boolean(publishAt) && !isPublished && (publishAt?.getTime() ?? 0) < now.getTime();
  const isChapterReopened = !IS_APPROVED_CHAPTER[chapterFlow.chapterStatus] && !isPublished;
  const followsVideo = Boolean(video) && !isChapterReopened;
  const core = followsVideo && video ? flowWithVideo(video, isOverdue, chapterFlow.chapterId) : flowWithoutVideo(chapterFlow);
  const stageIndex = STORY_STAGES.indexOf(core.stage);
  const doneCount = core.state === StageState.Done ? STORY_STAGES.length : stageIndex;
  const doneStages = STORY_STAGES.slice(0, doneCount);

  const waitingForWebArt = core.waitingForWebArt === true;

  return { ...core, isOverdue, doneStages, publishAt, waitingForWebArt };
}
