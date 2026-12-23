import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { STAGE_LABELS, type StoryAction, type StoryFlow } from "@/lib/story-flow/flow";
import { describeDeadline, type DeadlineLabel } from "@/lib/story-flow/today";
import { ScoreKind } from "./enums/ScoreKind.enum";
import { StateTone } from "./enums/StateTone.enum";
import { MS_PER_DAY } from "./constants/home.constant";
import { flowStepsOf, stepProgressOf, type FlowStep, type FlowStepProgress } from "./flow-steps";
import { publishedCoverUrlOf, thumbTextOf } from "./recent-videos";
import { describeScore, type ScoreView } from "./score";
import { taskAge, taskTabOf, type TaskAge } from "./task-tabs";
import type { TaskTab } from "./enums/TaskTab.enum";

/** Các điểm đã đọc cho một dòng việc; null khi chưa chấm. */
export interface TaskScores {
  /** Điểm Script Doctor của chương. */
  doctor: number | null;
  /** Điểm Doctor của dàn ý. */
  outline: number | null;
  /** Điểm QC của video. */
  qc: number | null;
}

/** Một dòng việc đã tính xong để hiện. */
export interface TaskRowModel {
  /** Khoá dòng, có tiền tố task-. */
  key: string;
  /** Tab chứa dòng; null khi chương đã đăng. */
  tab: TaskTab | null;
  /** Tiêu đề "Ch.N: tên". */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Tên kênh. */
  channelName: string;
  /** Tên bước hiện tại. */
  stageLabel: string;
  /** Lý do chương đang dừng ở đây. */
  reason: string;
  /** Chữ chip trạng thái. */
  chipLabel: string;
  /** Màu chip. */
  chipTone: StateTone;
  /** Việc gấp. */
  isUrgent: boolean;
  /** Nút chính; null khi máy tự làm. */
  action: StoryAction | null;
  /** Điểm kèm verdict; null khi chưa chấm. */
  score: ScoreView | null;
  /** Tuổi và cờ mới/cũ. */
  age: TaskAge;
  /** Hạn đăng. */
  deadline: DeadlineLabel;
  /** Chữ ô thumbnail. */
  thumbText: string;
  /** Ảnh bìa; null khi chưa có. */
  coverUrl: string | null;
  /** Dải tám bước quy trình. */
  steps: FlowStep[];
  /** Bước hiện tại trên tổng 8, cho dòng "Bước N/8 · tên". */
  stepProgress: FlowStepProgress;
  /** Bước hiện tại, chọn biểu tượng góc ô thumbnail. */
  stageIcon: StoryStage;
  /** Số thứ tự chọn màu nền ô chữ thumbnail. */
  tileIndex: number;
}

/** Màu chip theo trạng thái bước. */
const CHIP_TONE_BY_STATE: Record<StageState, StateTone> = {
  [StageState.Blocked]: StateTone.Bad,
  [StageState.Waiting]: StateTone.Warn,
  [StageState.Running]: StateTone.Run,
  [StageState.Done]: StateTone.Ok,
  [StageState.Todo]: StateTone.Neutral,
};

/**
 * Điểm hợp với bước hiện tại: dàn ý chấm dàn ý, duyệt video ưu tiên QC, các bước còn lại dùng điểm Doctor.
 * @param row - dòng việc
 * @param scores - các điểm đã đọc
 * @returns điểm kèm verdict; null khi chưa có
 */
function scoreOf(row: StoryRow, scores: TaskScores): ScoreView | null {
  const { stage } = row.flow;
  const { channel } = row;
  if (stage === StoryStage.Outline) {
    return describeScore(ScoreKind.Outline, channel, scores.outline);
  }

  if (stage === StoryStage.ReviewVideo && scores.qc !== null) {
    return describeScore(ScoreKind.Qc, channel, scores.qc);
  }

  return describeScore(ScoreKind.Doctor, channel, scores.doctor);
}

/**
 * Hạn của dòng: quá hẹn từ một ngày trở lên ghi số ngày, còn lại giữ chữ chung.
 * @param flow - vòng đời chương
 * @param now - bây giờ
 * @returns chữ hạn và cờ quá hẹn
 */
function deadlineOf(flow: StoryFlow, now: Date): DeadlineLabel {
  const deadline = describeDeadline(flow, now);
  if (!deadline.isOverdue || !flow.publishAt) {
    return deadline;
  }

  const lateMs = now.getTime() - flow.publishAt.getTime();
  const lateDays = Math.floor(lateMs / MS_PER_DAY);
  if (lateDays < 1) {
    return deadline;
  }

  return { text: `Quá hẹn ${lateDays} ngày`, isOverdue: true };
}

/**
 * Dòng việc đã tính xong từ một hàng bảng và các điểm.
 * @param row - hàng bảng
 * @param scores - điểm Doctor, dàn ý, QC
 * @param now - bây giờ
 * @returns mô hình dòng việc
 */
export function buildTaskRow(row: StoryRow, scores: TaskScores, now: Date): TaskRowModel {
  const { flow } = row;
  const isUrgent = flow.urgency === Urgency.Urgent;
  const steps = flowStepsOf(flow);

  return {
    key: `task-${row.chapterId}`, tab: taskTabOf(row), title: `Ch.${row.chapterNo}: ${row.title}`, channel: row.channel, channelName: row.channelLabel,
    stageLabel: STAGE_LABELS[flow.stage], reason: flow.reason, chipLabel: flow.stateLabel, chipTone: CHIP_TONE_BY_STATE[flow.state], isUrgent,
    action: flow.action, score: scoreOf(row, scores), age: taskAge(row, now), deadline: deadlineOf(flow, now), thumbText: thumbTextOf(row.title),
    coverUrl: publishedCoverUrlOf({ videoId: row.videoId, cover: row.cover, youtubeVideoId: row.youtubeVideoId }), steps, stepProgress: stepProgressOf(steps), stageIcon: flow.stage, tileIndex: row.chapterId,
  };
}
