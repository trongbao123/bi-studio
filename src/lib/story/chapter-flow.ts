import type { NodeId, StepState } from "@/lib/flow/model";
import type { Video } from "@/db/schema";
import {
  CHAPTER_FLOW_LABELS,
  CHAPTER_FLOW_WRITE_LABEL,
  CHAPTER_FLOW_WRITE_LIFE_LABEL,
  PIPELINE_IMAGES_NODE,
  PIPELINE_RENDER_NODE,
  PIPELINE_VOICE_NODE,
  YOUTUBE_STUDIO_VIDEO_URL,
} from "./constants/chapter-page.constant";
import type { ChapterFlowDetailValue } from "./chapter-flow-text";
import { ChapterFlowDetail } from "./enums/ChapterFlowDetail.enum";
import { LIFE_ACT_SHARES } from "./life-direction";
import { ChapterFlowStatus } from "./enums/ChapterFlowStatus.enum";
import { ChapterFlowStepId } from "./enums/ChapterFlowStepId.enum";
import { ChapterFlowTargetKind } from "./enums/ChapterFlowTargetKind.enum";
import { ChapterPageState } from "./enums/ChapterPageState.enum";
import { ChapterUploadStatus } from "./enums/ChapterUploadStatus.enum";
import { ChapterVideoStatus } from "./enums/ChapterVideoStatus.enum";
import { ChapterVideoStepState } from "./enums/ChapterVideoStepState.enum";
import { LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE } from "./life-doctor";

/** Số bước của dải quy trình. */
const FLOW_STEP_COUNT = CHAPTER_FLOW_LABELS.length;

/** Đích bấm của một bước. */
export interface ChapterFlowTarget {
  /** Loại đích. */
  kind: ChapterFlowTargetKind;
  /** Liên kết, null khi đích là chế độ/tab trong trang hoặc không bấm được. */
  href: string | null;
}

/** Một bước của dải quy trình chương. */
export interface ChapterFlowStep {
  /** Mã bước. */
  id: ChapterFlowStepId;
  /** Nhãn hiển thị. */
  label: string;
  /** Trạng thái bước. */
  status: ChapterFlowStatus;
  /** Dòng phụ dưới nhãn dạng mã kèm giá trị thô; chữ do `flowDetailText` dựng. */
  detail: ChapterFlowDetailValue;
  /** Nơi bước dẫn tới khi bấm. */
  target: ChapterFlowTarget;
}

/** Một bước pipeline video đã ghi. */
export interface ChapterFlowVideoStep {
  /** Trạng thái bước. */
  state: StepState;
  /** Lúc xong, ISO. */
  finishedAt?: string;
}

/** Phần video của chương mà dải quy trình cần. */
export interface ChapterFlowVideo {
  /** Mã video. */
  id: number;
  /** Trạng thái video. */
  status: Video["status"];
  /** Trạng thái đăng YouTube. */
  uploadStatus: Video["uploadStatus"];
  /** Video đang giữ trước khi xuất để sửa kịch bản. */
  editableHeld: boolean;
  /** Các bước pipeline đã ghi. */
  steps: Partial<Record<NodeId, ChapterFlowVideoStep>>;
  /** Điểm QC, null khi chưa có. */
  qcScore: number | null;
  /** Mã video trên YouTube, null khi chưa đăng. */
  youtubeVideoId: string | null;
}

/** Tiến độ viết cần cho dải quy trình. */
export interface ChapterFlowProgress {
  /** Lúc lượt viết bắt đầu, ISO. */
  startedAt: string;
  /** Lần cập nhật cuối, ISO. */
  updatedAt: string;
}

/** Dữ kiện dựng dải quy trình. */
export interface ChapterFlowFacts {
  /** Trạng thái trang chương. */
  state: ChapterPageState;
  /** Truyện chuyện đời có năm hồi. */
  isLife: boolean;
  /** Chương đã có chữ. */
  hasContent: boolean;
  /** Lúc tạo chương. */
  chapterCreatedAt: Date;
  /** Lần lưu chương gần nhất. */
  chapterUpdatedAt: Date;
  /** Lúc lượt viết xong gần nhất, ISO, null khi không biết. */
  writtenAt: string | null;
  /** Tiến độ viết, null khi chưa từng viết. */
  progress: ChapterFlowProgress | null;
  /** Hồi đang viết hoặc dừng, null khi không xác định. */
  activeAct: number | null;
  /** Điểm Script Doctor, null khi chưa chấm. */
  doctorScore: number | null;
  /** Video chính của chương, null khi chưa có. */
  video: ChapterFlowVideo | null;
  /** Giờ hiện tại, mili giây. */
  now: number;
}

/**
 * Dựng một bước từ các thành phần.
 * @param index - Vị trí bước trong dải.
 * @param status - Trạng thái bước.
 * @param detail - Dòng phụ.
 * @param target - Đích bấm.
 * @returns Bước hoàn chỉnh.
 */
function makeStep(index: number, status: ChapterFlowStatus, detail: ChapterFlowDetailValue, target: ChapterFlowTarget): ChapterFlowStep {
  const id = Object.values(ChapterFlowStepId)[index];

  return { id, label: CHAPTER_FLOW_LABELS[index], status, detail, target };
}

/**
 * Vị trí của một bước trong dải.
 * @param id - Mã bước.
 * @returns Chỉ số từ 0.
 */
function stepIndex(id: ChapterFlowStepId): number {
  return Object.values(ChapterFlowStepId).indexOf(id);
}

/** Đích không bấm được. */
const NO_TARGET: ChapterFlowTarget = { kind: ChapterFlowTargetKind.None, href: null };

/**
 * Bước chưa tới.
 * @param index - Vị trí bước.
 * @param target - Đích bấm khi bước đã bấm được.
 * @returns Bước ở trạng thái chưa tới.
 */
function upcomingStep(index: number, target: ChapterFlowTarget = NO_TARGET): ChapterFlowStep {
  return makeStep(index, ChapterFlowStatus.Upcoming, { code: ChapterFlowDetail.Pending }, target);
}

/**
 * Bước Viết theo trạng thái trang.
 * @param facts - Dữ kiện chương.
 * @returns Bước Viết.
 */
function writeStep(facts: ChapterFlowFacts): ChapterFlowStep {
  const target: ChapterFlowTarget = { kind: ChapterFlowTargetKind.WriteTab, href: null };
  const index = stepIndex(ChapterFlowStepId.Write);
  const act = facts.isLife && facts.activeAct !== null ? facts.activeAct : undefined;
  const startedAt = facts.progress ? Date.parse(facts.progress.startedAt) : facts.now;
  const updatedAt = facts.progress ? Date.parse(facts.progress.updatedAt) : facts.now;

  if (facts.state === ChapterPageState.Writing) {
    const detail = { code: ChapterFlowDetail.Writing, act, actTotal: LIFE_ACT_SHARES.length, elapsedMs: facts.now - startedAt };

    return makeStep(index, ChapterFlowStatus.Current, detail, target);
  }

  if (facts.state === ChapterPageState.Error) {
    const detail = { code: ChapterFlowDetail.WriteFailed, act, actTotal: LIFE_ACT_SHARES.length, elapsedMs: updatedAt - startedAt };

    return makeStep(index, ChapterFlowStatus.Failed, detail, target);
  }

  if (!facts.hasContent) {
    return makeStep(index, ChapterFlowStatus.Current, { code: ChapterFlowDetail.WaitWrite }, target);
  }

  const doneAt = facts.writtenAt ?? facts.chapterUpdatedAt.toISOString();

  return makeStep(index, ChapterFlowStatus.Done, { code: ChapterFlowDetail.Stamp, at: doneAt }, target);
}

/**
 * Nhãn và trạng thái của điểm Doctor theo hai ngưỡng đạt / chặn.
 * @param score - Điểm Doctor.
 * @returns Trạng thái bước và chữ phụ.
 */
function doctorVerdictOf(score: number): { status: ChapterFlowStatus; detail: ChapterFlowDetailValue } {
  if (score >= LIFE_DOCTOR_PASS_SCORE) {
    return { status: ChapterFlowStatus.Done, detail: { code: ChapterFlowDetail.DoctorPass, score } };
  }

  const code = score >= LIFE_DOCTOR_BLOCK_SCORE ? ChapterFlowDetail.DoctorLook : ChapterFlowDetail.DoctorFail;

  return { status: ChapterFlowStatus.Review, detail: { code, score } };
}

/**
 * Bước Doctor: chưa tới khi chưa có điểm hoặc chương đang viết lại.
 * @param facts - Dữ kiện chương.
 * @returns Bước Doctor.
 */
function doctorStep(facts: ChapterFlowFacts): ChapterFlowStep {
  const target: ChapterFlowTarget = { kind: ChapterFlowTargetKind.DoctorTab, href: null };
  const index = stepIndex(ChapterFlowStepId.Doctor);
  const rewriting = facts.state === ChapterPageState.Writing || facts.state === ChapterPageState.Outline;

  if (facts.doctorScore === null || rewriting) {
    return upcomingStep(index, target);
  }

  const verdict = doctorVerdictOf(facts.doctorScore);

  return makeStep(index, verdict.status, verdict.detail, target);
}

/**
 * Bước Duyệt theo trạng thái trang.
 * @param facts - Dữ kiện chương.
 * @returns Bước Duyệt.
 */
function approveStep(facts: ChapterFlowFacts): ChapterFlowStep {
  const target: ChapterFlowTarget = { kind: ChapterFlowTargetKind.ReadView, href: null };
  const index = stepIndex(ChapterFlowStepId.Approve);

  if (facts.state === ChapterPageState.PendingReview) {
    return makeStep(index, ChapterFlowStatus.Current, { code: ChapterFlowDetail.WaitApprove }, target);
  }

  const approved = facts.state === ChapterPageState.Approved || facts.state === ChapterPageState.Held;
  if (!approved) {
    return upcomingStep(index, target);
  }

  return makeStep(index, ChapterFlowStatus.Done, { code: ChapterFlowDetail.Stamp, at: facts.chapterUpdatedAt.toISOString() }, target);
}

/**
 * Video đã qua bước dựng, nên bước thiếu nhật ký được coi là xong.
 * @param video - Video của chương.
 * @returns Đã dựng xong.
 */
function isPastRender(video: ChapterFlowVideo): boolean {
  const settled = [ChapterVideoStatus.AwaitingApproval, ChapterVideoStatus.Ready, ChapterVideoStatus.Published].some((status) => status === video.status);
  const heldAfterRender = video.status === ChapterVideoStatus.Held && !video.editableHeld;

  return settled || heldAfterRender;
}

/**
 * Đích bấm của bước video: trang video kèm neo bước.
 * @param video - Video của chương.
 * @param id - Mã bước, dùng làm neo.
 * @returns Đích tới trang video.
 */
function videoTarget(video: ChapterFlowVideo, id: ChapterFlowStepId): ChapterFlowTarget {
  return { kind: ChapterFlowTargetKind.Video, href: `/videos/${video.id}#${id}` };
}

/**
 * Bước pipeline video (giọng đọc, ảnh cảnh, dựng phim) theo nhật ký bước.
 * @param index - Vị trí bước trong dải.
 * @param node - Mã bước pipeline ghi tiến độ.
 * @param video - Video của chương.
 * @returns Bước tương ứng; chưa tới khi pipeline chưa ghi và video chưa qua bước dựng.
 */
function pipelineStep(index: number, node: NodeId, video: ChapterFlowVideo): ChapterFlowStep {
  const id = Object.values(ChapterFlowStepId)[index];
  const target = videoTarget(video, id);
  const recorded = video.steps[node];
  const finished: ChapterFlowDetailValue = recorded?.finishedAt ? { code: ChapterFlowDetail.Stamp, at: recorded.finishedAt } : { code: ChapterFlowDetail.Done };

  if (recorded?.state === ChapterVideoStepState.Error) {
    return makeStep(index, ChapterFlowStatus.Failed, { code: ChapterFlowDetail.StepError }, target);
  }

  if (recorded?.state === ChapterVideoStepState.Run) {
    const running = { code: node === PIPELINE_RENDER_NODE ? ChapterFlowDetail.Rendering : ChapterFlowDetail.Running };

    return makeStep(index, ChapterFlowStatus.Current, running, target);
  }

  if (recorded?.state === ChapterVideoStepState.Done || recorded?.state === ChapterVideoStepState.Skip) {
    return makeStep(index, ChapterFlowStatus.Done, finished, target);
  }

  if (isPastRender(video)) {
    return makeStep(index, ChapterFlowStatus.Done, finished, target);
  }

  return upcomingStep(index);
}

/**
 * Bước Dựng phim: video giữ trước khi xuất là lỗi chờ sửa; đang dựng mà chưa ghi bước vẫn là hiện tại.
 * @param index - Vị trí bước.
 * @param video - Video của chương.
 * @returns Bước Dựng phim.
 */
function renderStep(index: number, video: ChapterFlowVideo): ChapterFlowStep {
  if (video.editableHeld) {
    return makeStep(index, ChapterFlowStatus.Failed, { code: ChapterFlowDetail.HeldForEdit }, videoTarget(video, ChapterFlowStepId.Render));
  }

  const step = pipelineStep(index, PIPELINE_RENDER_NODE, video);
  const queuedOrRendering = video.status === ChapterVideoStatus.Rendering && step.status === ChapterFlowStatus.Upcoming;
  if (queuedOrRendering) {
    return makeStep(index, ChapterFlowStatus.Current, { code: ChapterFlowDetail.Rendering }, videoTarget(video, ChapterFlowStepId.Render));
  }

  return step;
}

/**
 * Bước QC theo trạng thái video sau khi dựng.
 * @param index - Vị trí bước.
 * @param video - Video của chương.
 * @returns Bước QC.
 */
function qcStep(index: number, video: ChapterFlowVideo): ChapterFlowStep {
  const target = videoTarget(video, ChapterFlowStepId.Qc);

  if (video.status === ChapterVideoStatus.AwaitingApproval) {
    return makeStep(index, ChapterFlowStatus.Current, { code: ChapterFlowDetail.QcWaiting }, target);
  }

  if (video.status === ChapterVideoStatus.Held && !video.editableHeld) {
    return makeStep(index, ChapterFlowStatus.Failed, { code: ChapterFlowDetail.QcHeld }, target);
  }

  const passed = video.status === ChapterVideoStatus.Ready || video.status === ChapterVideoStatus.Published;
  if (!passed) {
    return upcomingStep(index);
  }

  const detail: ChapterFlowDetailValue = video.qcScore === null ? { code: ChapterFlowDetail.Done } : { code: ChapterFlowDetail.QcScore, score: video.qcScore };

  return makeStep(index, ChapterFlowStatus.Done, detail, target);
}

/**
 * Bước Đăng YouTube theo trạng thái đăng của video.
 * @param index - Vị trí bước.
 * @param video - Video của chương.
 * @returns Bước Đăng YouTube.
 */
function publishStep(index: number, video: ChapterFlowVideo): ChapterFlowStep {
  const href = video.youtubeVideoId ? YOUTUBE_STUDIO_VIDEO_URL.replace("{id}", video.youtubeVideoId) : null;
  const target: ChapterFlowTarget = href ? { kind: ChapterFlowTargetKind.External, href } : NO_TARGET;

  if (video.uploadStatus === ChapterUploadStatus.Failed) {
    return makeStep(index, ChapterFlowStatus.Failed, { code: ChapterFlowDetail.PublishFailed }, target);
  }

  if (video.status === ChapterVideoStatus.Published) {
    return makeStep(index, ChapterFlowStatus.Done, { code: ChapterFlowDetail.Published }, target);
  }

  if (video.uploadStatus === ChapterUploadStatus.Uploading) {
    return makeStep(index, ChapterFlowStatus.Current, { code: ChapterFlowDetail.Uploading }, target);
  }

  if (video.status === ChapterVideoStatus.Ready) {
    return makeStep(index, ChapterFlowStatus.Current, { code: ChapterFlowDetail.WaitPublish }, target);
  }

  return upcomingStep(index);
}

/**
 * Đánh dấu bước lỗi cho video dựng lỗi mà nhật ký không ghi bước nào lỗi.
 * @param steps - Ba bước pipeline video đã dựng.
 * @param video - Video của chương.
 * @returns Ba bước, bước chưa xong đầu tiên là lỗi khi video lỗi.
 */
function markVideoFailure(steps: ChapterFlowStep[], video: ChapterFlowVideo): ChapterFlowStep[] {
  const failedVideo = video.status === ChapterVideoStatus.Failed;
  const alreadyFailed = steps.some((step) => step.status === ChapterFlowStatus.Failed);
  if (!failedVideo || alreadyFailed) {
    return steps;
  }

  const firstOpen = steps.findIndex((step) => step.status !== ChapterFlowStatus.Done);
  const replaceAt = (step: ChapterFlowStep, position: number): ChapterFlowStep =>
    position === firstOpen ? { ...step, status: ChapterFlowStatus.Failed, detail: { code: ChapterFlowDetail.RenderFailed } } : step;

  return steps.map(replaceAt);
}

/**
 * Năm bước sau Duyệt: Giọng đọc, Ảnh cảnh, Dựng phim, QC, Đăng YouTube.
 * @param video - Video của chương, null khi chưa có.
 * @returns Năm bước; chưa tới hết khi chưa có video.
 */
function videoSteps(video: ChapterFlowVideo | null): ChapterFlowStep[] {
  const voice = stepIndex(ChapterFlowStepId.Voice);
  if (video === null) {
    return Array.from({ length: FLOW_STEP_COUNT - voice }, (_unused, offset) => upcomingStep(voice + offset));
  }

  const built = [
    pipelineStep(voice, PIPELINE_VOICE_NODE, video),
    pipelineStep(stepIndex(ChapterFlowStepId.Images), PIPELINE_IMAGES_NODE, video),
    renderStep(stepIndex(ChapterFlowStepId.Render), video),
  ];
  const marked = markVideoFailure(built, video);
  const qc = qcStep(stepIndex(ChapterFlowStepId.Qc), video);
  const publish = publishStep(stepIndex(ChapterFlowStepId.Publish), video);

  return [...marked, qc, publish];
}

/**
 * Chín bước của dải quy trình chương, từ Dàn ý tới Đăng YouTube.
 * @param facts - Trạng thái trang, tiến độ viết, điểm Doctor và video của chương.
 * @returns Chín bước theo thứ tự.
 */
export function chapterFlowSteps(facts: ChapterFlowFacts): ChapterFlowStep[] {
  const outlineTarget: ChapterFlowTarget = { kind: ChapterFlowTargetKind.Cards, href: null };
  const outline = makeStep(0, ChapterFlowStatus.Done, { code: ChapterFlowDetail.Stamp, at: facts.chapterCreatedAt.toISOString() }, outlineTarget);
  const write = writeStep(facts);
  const writeLabel = facts.isLife ? CHAPTER_FLOW_WRITE_LIFE_LABEL : CHAPTER_FLOW_WRITE_LABEL;
  const labelled = { ...write, label: writeLabel };

  return [outline, labelled, doctorStep(facts), approveStep(facts), ...videoSteps(facts.video)];
}
