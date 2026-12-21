import type { NodeId, StepState } from "@/lib/flow/model";
import { SECONDS_PER_MINUTE } from "@/lib/storyboard/constants/storyboard.constant";
import type { Video } from "@/db/schema";
import {
  CHAPTER_FLOW_LABELS,
  CHAPTER_FLOW_PENDING_DETAIL,
  CHAPTER_FLOW_TIME_ZONE,
  CHAPTER_FLOW_WRITE_LABEL,
  CHAPTER_FLOW_WRITE_LIFE_LABEL,
  FLOW_STAMP_PARTS,
  MS_PER_SECOND,
  PIPELINE_IMAGES_NODE,
  PIPELINE_RENDER_NODE,
  PIPELINE_VOICE_NODE,
  TWO_DIGIT,
  YOUTUBE_STUDIO_VIDEO_URL,
} from "./constants/chapter-page.constant";
import { ChapterFlowStatus } from "./enums/ChapterFlowStatus.enum";
import { ChapterFlowStepId } from "./enums/ChapterFlowStepId.enum";
import { ChapterFlowTargetKind } from "./enums/ChapterFlowTargetKind.enum";
import { ChapterPageState } from "./enums/ChapterPageState.enum";
import { ChapterUploadStatus } from "./enums/ChapterUploadStatus.enum";
import { ChapterVideoStatus } from "./enums/ChapterVideoStatus.enum";
import { ChapterVideoStepState } from "./enums/ChapterVideoStepState.enum";
import { LIFE_ACT_SHARES } from "./life-direction";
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
  /** Dòng phụ dưới nhãn: giờ xong, điểm hoặc việc đang chờ. */
  detail: string;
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
  /** Quyết định QC, null khi chưa có. */
  qcDecision: string | null;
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
 * Giờ theo múi giờ Việt Nam, dạng "18/12 14:02".
 * @param moment - Thời điểm cần hiển thị.
 * @returns Chuỗi ngày/tháng giờ:phút.
 */
export function formatFlowStamp(moment: Date): string {
  const formatter = new Intl.DateTimeFormat("vi-VN", {
    timeZone: CHAPTER_FLOW_TIME_ZONE, day: TWO_DIGIT, month: TWO_DIGIT, hour: TWO_DIGIT, minute: TWO_DIGIT, hourCycle: "h23",
  });
  const parts = formatter.formatToParts(moment);
  const part = (type: string): string => parts.find((entry) => entry.type === type)?.value ?? "";
  const { day, month, hour, minute } = FLOW_STAMP_PARTS;

  const stamp = `${part(day)}/${part(month)} ${part(hour)}:${part(minute)}`;

  return stamp;
}

/**
 * Thời gian đã chạy dạng "45 giây", "4 phút", "2 phút 40".
 * @param elapsedMs - Số mili giây đã chạy.
 * @returns Chuỗi thời gian; số âm tính là 0 giây.
 */
export function formatFlowElapsed(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / MS_PER_SECOND));
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;

  if (minutes === 0) {
    return `${seconds} giây`;
  }

  const detail = seconds === 0 ? `${minutes} phút` : `${minutes} phút ${seconds}`;

  return detail;
}

/**
 * Dựng một bước từ các thành phần.
 * @param index - Vị trí bước trong dải.
 * @param status - Trạng thái bước.
 * @param detail - Dòng phụ.
 * @param target - Đích bấm.
 * @returns Bước hoàn chỉnh.
 */
function makeStep(index: number, status: ChapterFlowStatus, detail: string, target: ChapterFlowTarget): ChapterFlowStep {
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
  return makeStep(index, ChapterFlowStatus.Upcoming, CHAPTER_FLOW_PENDING_DETAIL, target);
}

/**
 * Bước Viết theo trạng thái trang.
 * @param facts - Dữ kiện chương.
 * @returns Bước Viết.
 */
function writeStep(facts: ChapterFlowFacts): ChapterFlowStep {
  const target: ChapterFlowTarget = { kind: ChapterFlowTargetKind.WriteTab, href: null };
  const index = stepIndex(ChapterFlowStepId.Write);
  const act = facts.activeAct;
  const actTotal = LIFE_ACT_SHARES.length;
  const startedAt = facts.progress ? Date.parse(facts.progress.startedAt) : facts.now;
  const updatedAt = facts.progress ? Date.parse(facts.progress.updatedAt) : facts.now;

  if (facts.state === ChapterPageState.Writing) {
    const elapsed = formatFlowElapsed(facts.now - startedAt);
    const where = facts.isLife && act !== null ? `Hồi ${act}/${actTotal}` : "Đang viết";

    return makeStep(index, ChapterFlowStatus.Current, `${where} · ${elapsed}`, target);
  }

  if (facts.state === ChapterPageState.Error) {
    const elapsed = formatFlowElapsed(updatedAt - startedAt);
    const where = facts.isLife && act !== null ? `Lỗi ở hồi ${act}` : "Viết lỗi";

    return makeStep(index, ChapterFlowStatus.Failed, `${where} · ${elapsed}`, target);
  }

  if (!facts.hasContent) {
    return makeStep(index, ChapterFlowStatus.Current, "Chờ viết", target);
  }

  const doneAt = facts.writtenAt ? new Date(facts.writtenAt) : facts.chapterUpdatedAt;

  return makeStep(index, ChapterFlowStatus.Done, formatFlowStamp(doneAt), target);
}

/**
 * Nhãn và trạng thái của điểm Doctor theo hai ngưỡng đạt / chặn.
 * @param score - Điểm Doctor.
 * @returns Trạng thái bước và chữ phụ.
 */
function doctorVerdictOf(score: number): { status: ChapterFlowStatus; detail: string } {
  const rounded = Math.round(score);

  if (score >= LIFE_DOCTOR_PASS_SCORE) {
    return { status: ChapterFlowStatus.Done, detail: `${rounded} · Đạt` };
  }

  const verdict = score >= LIFE_DOCTOR_BLOCK_SCORE ? "cần xem" : "chưa đạt";
  const detail = `${rounded} · ${verdict}`;

  return { status: ChapterFlowStatus.Review, detail };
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
    return makeStep(index, ChapterFlowStatus.Current, "Chờ bạn duyệt", target);
  }

  const approved = facts.state === ChapterPageState.Approved || facts.state === ChapterPageState.Held;
  if (!approved) {
    return upcomingStep(index, target);
  }

  return makeStep(index, ChapterFlowStatus.Done, formatFlowStamp(facts.chapterUpdatedAt), target);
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
  const finished = recorded?.finishedAt ? formatFlowStamp(new Date(recorded.finishedAt)) : "xong";

  if (recorded?.state === ChapterVideoStepState.Error) {
    return makeStep(index, ChapterFlowStatus.Failed, "Lỗi", target);
  }

  if (recorded?.state === ChapterVideoStepState.Run) {
    const running = node === PIPELINE_RENDER_NODE ? "Đang dựng" : "Đang chạy";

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
    return makeStep(index, ChapterFlowStatus.Failed, "Giữ lại, chờ sửa", videoTarget(video, ChapterFlowStepId.Render));
  }

  const step = pipelineStep(index, PIPELINE_RENDER_NODE, video);
  const queuedOrRendering = video.status === ChapterVideoStatus.Rendering && step.status === ChapterFlowStatus.Upcoming;
  if (queuedOrRendering) {
    return makeStep(index, ChapterFlowStatus.Current, "Đang dựng", videoTarget(video, ChapterFlowStepId.Render));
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
    return makeStep(index, ChapterFlowStatus.Current, "Chờ duyệt video", target);
  }

  if (video.status === ChapterVideoStatus.Held && !video.editableHeld) {
    return makeStep(index, ChapterFlowStatus.Failed, "Giữ lại", target);
  }

  const passed = video.status === ChapterVideoStatus.Ready || video.status === ChapterVideoStatus.Published;
  if (!passed) {
    return upcomingStep(index);
  }

  const detail = video.qcScore === null ? "xong" : `${Math.round(video.qcScore)} điểm`;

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
    return makeStep(index, ChapterFlowStatus.Failed, "Đăng lỗi", target);
  }

  if (video.status === ChapterVideoStatus.Published) {
    return makeStep(index, ChapterFlowStatus.Done, "Đã đăng", target);
  }

  if (video.uploadStatus === ChapterUploadStatus.Uploading) {
    return makeStep(index, ChapterFlowStatus.Current, "Đang đăng", target);
  }

  if (video.status === ChapterVideoStatus.Ready) {
    return makeStep(index, ChapterFlowStatus.Current, "Chờ đăng", target);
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
    position === firstOpen ? { ...step, status: ChapterFlowStatus.Failed, detail: "Lỗi dựng" } : step;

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
  const outline = makeStep(0, ChapterFlowStatus.Done, formatFlowStamp(facts.chapterCreatedAt), outlineTarget);
  const write = writeStep(facts);
  const writeLabel = facts.isLife ? CHAPTER_FLOW_WRITE_LIFE_LABEL : CHAPTER_FLOW_WRITE_LABEL;
  const labelled = { ...write, label: writeLabel };

  return [outline, labelled, doctorStep(facts), approveStep(facts), ...videoSteps(facts.video)];
}
