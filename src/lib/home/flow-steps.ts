import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import type { StoryFlow } from "@/lib/story-flow/flow";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { CURRENT_STEP_BY_STAGE, FLOW_STEP_LABELS, FLOW_STEP_ORDER } from "./constants/home.constant";
import { FlowStepKey } from "./enums/FlowStepKey.enum";
import { FlowStepState } from "./enums/FlowStepState.enum";

/** Một bước của dải quy trình chương. */
export interface FlowStep {
  /** Khoá bước. */
  key: FlowStepKey;
  /** Tên hiện cho bước. */
  label: string;
  /** Trạng thái của bước. */
  state: FlowStepState;
}

/** Vị trí bước hiện tại trong dải quy trình, dùng cho dòng "Bước N/8 · tên". */
export interface FlowStepProgress {
  /** Số thứ tự bước hiện tại, tính từ 1. */
  position: number;
  /** Tổng số bước. */
  total: number;
  /** Tên bước hiện tại. */
  name: string;
}

/** Phần vòng đời đủ để dựng dải quy trình. */
export type FlowStepsInput = Pick<StoryFlow, "stage" | "state" | "waitingForWebArt">;

/**
 * Bước chương đang đứng; chờ vẽ ảnh trên web thì đứng ở bước Ảnh.
 * @param flow - vòng đời chương
 * @returns khoá bước hiện tại
 */
function currentStepOf(flow: FlowStepsInput): FlowStepKey {
  if (flow.stage === StoryStage.Render && flow.waitingForWebArt) {
    return FlowStepKey.Art;
  }

  return CURRENT_STEP_BY_STAGE[flow.stage];
}

/**
 * Chương đã xong toàn bộ.
 * @param flow - vòng đời chương
 * @returns true khi đã đăng
 */
function isFinished(flow: FlowStepsInput): boolean {
  return flow.stage === StoryStage.Publish && flow.state === StageState.Done;
}

/**
 * Bước duyệt video sau khi đã dựng: các bước dựng đã xong, chỉ còn Duyệt và Đăng.
 * @param flow - vòng đời chương
 * @returns true khi chương chờ duyệt video
 */
function isReviewingVideo(flow: FlowStepsInput): boolean {
  return flow.stage === StoryStage.ReviewVideo;
}

/**
 * Trạng thái một bước so với bước hiện tại.
 * @param index - vị trí bước trong dải
 * @param currentIndex - vị trí bước hiện tại
 * @param flow - vòng đời chương
 * @returns trạng thái bước
 */
function stepStateAt(index: number, currentIndex: number, flow: FlowStepsInput): FlowStepState {
  if (index === currentIndex) {
    if (flow.state === StageState.Blocked) {
      return FlowStepState.Failed;
    }

    return FlowStepState.Current;
  }

  if (index < currentIndex) {
    return FlowStepState.Done;
  }

  const reviewIndex = FLOW_STEP_ORDER.indexOf(FlowStepKey.Review);
  const isDoneAfterReview = isReviewingVideo(flow) && index > reviewIndex && index < FLOW_STEP_ORDER.length - 1;

  return isDoneAfterReview ? FlowStepState.Done : FlowStepState.Todo;
}

/**
 * Dải tám bước của một chương theo bước vòng đời hiện tại.
 * @param flow - bước, trạng thái và cờ chờ vẽ ảnh của chương
 * @returns tám bước với trạng thái từng bước
 */
export function flowStepsOf(flow: FlowStepsInput): FlowStep[] {
  const stepsDone = isFinished(flow);
  const currentIndex = FLOW_STEP_ORDER.indexOf(currentStepOf(flow));
  const toStep = (key: FlowStepKey, index: number): FlowStep => {
    const state = stepsDone ? FlowStepState.Done : stepStateAt(index, currentIndex, flow);

    return { key, label: FLOW_STEP_LABELS[key], state };
  };

  return FLOW_STEP_ORDER.map(toStep);
}

/**
 * Bước đang đứng của dải; không có bước đang chạy thì là bước cuối (chương đã xong).
 * @param steps - dải tám bước
 * @returns vị trí, tổng và tên bước hiện tại
 */
export function stepProgressOf(steps: FlowStep[]): FlowStepProgress {
  const activeIndex = steps.findIndex((step) => step.state === FlowStepState.Current || step.state === FlowStepState.Failed);
  const lastIndex = steps.length - 1;
  const index = activeIndex >= 0 ? activeIndex : lastIndex;

  return { position: index + 1, total: steps.length, name: steps[index].label };
}
