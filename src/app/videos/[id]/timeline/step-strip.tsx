import type { NodeId, StepState } from "@/lib/flow/model";
import type { StepProgress, VideoProgress } from "@/lib/flow/progress";
import { LIVE_STALE_MINUTES, MIN_PARTS_FOR_ETA, MS_PER_MINUTE, PERCENT } from "./constants/timeline.constant";
import { RenderStatus } from "./enums/RenderStatus.enum";
import { StripState } from "./enums/StripState.enum";

/** Một ô của dải sáu bước. */
export type StripStep = {
  /** Tên bước hiện cho chủ kênh. */
  label: string;
  /** Trạng thái bước. */
  state: StripState;
};

/** Trạng thái video sau khi máy dựng xong: bước máy đều đã qua. */
const POST_RENDER_STATUSES: string[] = [RenderStatus.AwaitingApproval, RenderStatus.Held, RenderStatus.Ready, RenderStatus.Published];

/** Trạng thái video đang chờ chủ kênh duyệt. */
const OWNER_WAITING_STATUSES: string[] = [RenderStatus.AwaitingApproval, RenderStatus.Held, RenderStatus.Ready];

/** Trạng thái video mà máy còn đang dựng. */
const MACHINE_BUSY_STATUSES: string[] = [RenderStatus.Rendering, RenderStatus.Queued];

/** Trạng thái bước của pipeline đổi sang trạng thái ô trên dải; bước bỏ qua coi như xong. */
export const STRIP_STATE_BY_STEP_STATE: Record<StepState, StripState> = {
  wait: StripState.Wait, run: StripState.Run, done: StripState.Done, error: StripState.Error, skip: StripState.Done,
};

/** Bốn bước máy đọc thẳng từ tiến độ pipeline, theo thứ tự, kèm nhãn. */
const MACHINE_STEPS: { id: NodeId; label: string }[] = [
  { id: "agent", label: "Viết truyện" },
  { id: "images", label: "Vẽ ảnh" },
  { id: "tts", label: "Đọc giọng" },
  { id: "video", label: "Ghép video" },
];

/** Nhãn bước khi nói về bước đang chạy, kể cả bước không nằm trên dải. */
const RUNNING_LABEL: Record<NodeId, string> = {
  trigger: "Khởi động", agent: "Viết truyện", images: "Vẽ ảnh", tts: "Đọc giọng", i2v: "Clip động", video: "Ghép video", youtube: "Đăng YouTube",
};

/** Đơn vị đếm của từng bước khi nói "đoạn 168/272". */
const RUNNING_UNIT: Partial<Record<NodeId, string>> = { images: "ảnh", i2v: "clip" };

/** Đơn vị đếm mặc định. */
const DEFAULT_UNIT = "đoạn";

/** Thứ tự tìm bước đang chạy để nói ra dòng tiến độ. */
const RUNNING_ORDER: NodeId[] = ["trigger", "agent", "images", "tts", "i2v", "video", "youtube"];

/**
 * Đổi trạng thái bước của pipeline sang trạng thái dải.
 *
 * @param step - Tiến độ bước, undefined khi pipeline chưa ghi gì.
 * @param status - Trạng thái video.
 * @returns Bước chưa ghi mà video đã qua khâu dựng thì coi như xong; bước bỏ qua (`skip`) coi như xong.
 */
function toStripState(step: StepProgress | undefined, status: string): StripState {
  if (step) return STRIP_STATE_BY_STEP_STATE[step.state];

  return POST_RENDER_STATUSES.includes(status) ? StripState.Done : StripState.Wait;
}

/**
 * Suy trạng thái bước Kiểm tra từ trạng thái video.
 *
 * @param videoStep - Trạng thái bước ghép video trên dải.
 * @param status - Trạng thái video.
 * @returns Xong khi video đã sang khâu duyệt; đang chạy khi bước ghép vừa xong mà máy QC chưa trả kết quả.
 */
function resolveQcState(videoStep: StripState, status: string): StripState {
  if (POST_RENDER_STATUSES.includes(status)) return StripState.Done;

  const isWaitingForQc = videoStep === StripState.Done && MACHINE_BUSY_STATUSES.includes(status);

  return isWaitingForQc ? StripState.Run : StripState.Wait;
}

/**
 * Suy trạng thái bước Duyệt & đăng.
 *
 * @param youtube - Tiến độ bước đăng YouTube, undefined khi chưa ghi.
 * @param status - Trạng thái video.
 * @returns Xong khi đã đăng; đang chạy khi chờ chủ kênh duyệt hoặc đang đăng.
 */
function resolveApproveState(youtube: StepProgress | undefined, status: string): StripState {
  const youtubeState = youtube ? STRIP_STATE_BY_STEP_STATE[youtube.state] : null;
  if (status === RenderStatus.Published || youtubeState === StripState.Done) return StripState.Done;
  if (youtubeState === StripState.Error) return StripState.Error;

  const isAwaitingOwnerOrPosting = OWNER_WAITING_STATUSES.includes(status) || youtubeState === StripState.Run;

  return isAwaitingOwnerOrPosting ? StripState.Run : StripState.Wait;
}

/**
 * Đánh dấu lỗi vào bước đầu tiên chưa xong khi video thất bại mà pipeline không ghi bước nào lỗi.
 *
 * @param steps - Sáu ô đã suy.
 * @param status - Trạng thái video.
 * @returns Giữ nguyên khi video không thất bại hoặc đã có ô lỗi; không thì ô chưa xong đầu tiên thành lỗi.
 */
function markFailedStep(steps: StripStep[], status: string): StripStep[] {
  const hasErrorStep = steps.some((step) => step.state === StripState.Error);
  const firstUnfinished = steps.findIndex((step) => step.state !== StripState.Done);
  const isFailureUnmarked = status === RenderStatus.Failed && !hasErrorStep && firstUnfinished >= 0;
  if (!isFailureUnmarked) return steps;

  return steps.map((step, position) => (position === firstUnfinished ? { ...step, state: StripState.Error } : step));
}

/**
 * Dựng dải sáu bước Viết truyện, Vẽ ảnh, Đọc giọng, Ghép video, Kiểm tra, Duyệt & đăng.
 *
 * @param progress - Tiến độ pipeline của video.
 * @param status - Trạng thái video (`videos.status`); Kiểm tra và Duyệt & đăng suy từ đây vì pipeline không ghi tiến độ hai bước đó.
 * @returns Đúng sáu ô theo thứ tự.
 */
export function stepStrip(progress: VideoProgress, status: string): StripStep[] {
  const machine = MACHINE_STEPS.map(({ id, label }) => ({ label, state: toStripState(progress.steps[id], status) }));
  const videoState = machine[machine.length - 1].state;
  const steps: StripStep[] = [
    ...machine,
    { label: "Kiểm tra", state: resolveQcState(videoState, status) },
    { label: "Duyệt & đăng", state: resolveApproveState(progress.steps.youtube, status) },
  ];

  return markFailedStep(steps, status);
}

/**
 * Cho biết bước pipeline đang chạy.
 *
 * @param step - Tiến độ bước, undefined khi chưa ghi.
 * @returns `true` khi bước ở trạng thái chạy.
 */
function isRunning(step: StepProgress | undefined): boolean {
  return step !== undefined && STRIP_STATE_BY_STEP_STATE[step.state] === StripState.Run;
}

/**
 * Tìm bước đang chạy đầu tiên theo thứ tự pipeline.
 *
 * @param progress - Tiến độ pipeline.
 * @returns Id và tiến độ bước, undefined khi không bước nào chạy.
 */
function findRunningStep(progress: VideoProgress): { id: NodeId; step: StepProgress } | undefined {
  const id = RUNNING_ORDER.find((nodeId) => isRunning(progress.steps[nodeId]));

  return id ? { id, step: progress.steps[id] as StepProgress } : undefined;
}

/**
 * Lấy mốc giờ mới nhất mà pipeline ghi ở bất kỳ bước nào.
 *
 * @param progress - Tiến độ pipeline.
 * @returns Mili giây của mốc mới nhất; null khi không bước nào có mốc giờ hợp lệ.
 */
function latestProgressMs(progress: VideoProgress): number | null {
  const steps = Object.values(progress.steps).filter((step): step is StepProgress => step !== undefined);
  const stamps = steps.flatMap((step) => [step.startedAt, step.tickAt, step.finishedAt, step.log.at(-1)?.at]);
  const times = stamps.filter((stamp): stamp is string => stamp !== undefined).map((stamp) => Date.parse(stamp));
  const validTimes = times.filter((time) => Number.isFinite(time));

  if (validTimes.length === 0) return null;

  const latestMs = Math.max(...validTimes);

  return latestMs;
}

/**
 * Cho biết trang có nên tự làm mới: máy còn dựng và tiến độ vừa nhích gần đây.
 * Video xếp hàng chưa có bước nào chạy, hoặc kẹt `rendering` quá `LIVE_STALE_MINUTES` phút, thì không làm mới.
 *
 * @param progress - Tiến độ pipeline.
 * @param status - Trạng thái video.
 * @param nowMs - Mili giây hiện tại.
 * @returns `true` khi cần làm mới đều đặn.
 */
export function isPipelineLive(progress: VideoProgress, status: string, nowMs: number): boolean {
  if (!MACHINE_BUSY_STATUSES.includes(status)) return false;

  const hasRunningStep = RUNNING_ORDER.some((nodeId) => isRunning(progress.steps[nodeId]));
  const latestMs = latestProgressMs(progress);
  const isFresh = latestMs === null ? hasRunningStep : nowMs - latestMs <= LIVE_STALE_MINUTES * MS_PER_MINUTE;

  return isFresh && (hasRunningStep || status === RenderStatus.Rendering);
}

/**
 * Ước số phút còn lại từ tốc độ đã đo trong log.
 *
 * @param step - Bước đang chạy có `startedAt`, mốc cuối (`tickAt` hoặc log cuối) và phần đã xong.
 * @returns Số phút làm tròn, null khi chưa đo được (thiếu mốc giờ, mới đọc ít phần, hoặc còn dưới một phút).
 */
function estimateMinutesLeft(step: StepProgress): number | null {
  const { long: part, startedAt } = step;
  const lastAt = step.tickAt ?? step.log.at(-1)?.at;
  const isMeasurable = part !== undefined && startedAt !== undefined && lastAt !== undefined && part.done >= MIN_PARTS_FOR_ETA;
  if (!isMeasurable) return null;

  const elapsedMs = Date.parse(lastAt) - Date.parse(startedAt);
  if (!(elapsedMs > 0)) return null;

  const msLeft = ((part.total - part.done) * elapsedMs) / part.done;
  const minutesLeft = Math.round(msLeft / MS_PER_MINUTE);

  return minutesLeft >= 1 ? minutesLeft : null;
}

/**
 * Dòng nói máy đang làm gì ở bước đang chạy.
 *
 * @param progress - Tiến độ pipeline.
 * @returns Ví dụ "Đọc giọng: đoạn 168/272"; thêm " · còn ~N phút" chỉ khi đo được tốc độ từ log; null khi không bước nào chạy.
 */
export function runningLine(progress: VideoProgress): string | null {
  const running = findRunningStep(progress);
  if (!running) return null;

  const { id, step } = running;
  const label = RUNNING_LABEL[id];
  if (!step.long || step.long.total <= 0) return `${label}: đang chạy`;

  const unit = RUNNING_UNIT[id] ?? DEFAULT_UNIT;
  const base = `${label}: ${unit} ${step.long.done}/${step.long.total}`;
  const minutesLeft = estimateMinutesLeft(step);

  return minutesLeft === null ? base : `${base} · còn ~${minutesLeft} phút`;
}

/**
 * Tỉ lệ hoàn thành của bước đang chạy.
 *
 * @param progress - Tiến độ pipeline.
 * @returns Số từ 0 đến 1; null khi không bước nào chạy hoặc bước đó không đếm được.
 */
export function runningFraction(progress: VideoProgress): number | null {
  const part = findRunningStep(progress)?.step.long;
  if (!part || part.total <= 0) return null;

  return Math.min(part.done / part.total, 1);
}

/** Kiểu từng ô theo trạng thái. */
const PILL_CLASS: Record<StripState, string> = {
  [StripState.Done]: "bg-ok-bg text-jade",
  [StripState.Run]: "bg-btn font-semibold text-white",
  [StripState.Wait]: "bg-white/5 text-muted",
  [StripState.Error]: "bg-bad-bg font-semibold text-danger",
};

/** Dấu đầu nhãn theo trạng thái. */
const PILL_MARK: Record<StripState, string> = { [StripState.Done]: "✓ ", [StripState.Run]: "● ", [StripState.Wait]: "", [StripState.Error]: "! " };

/** Props của dải sáu bước. */
interface StepStripProps {
  /** Sáu ô của dải. */
  steps: StripStep[];
  /** Dòng tiến độ của bước đang chạy, null khi không có. */
  line: string | null;
  /** Tỉ lệ hoàn thành 0–1 của bước đang chạy, null khi không đếm được. */
  fraction: number | null;
}

/**
 * Dải sáu bước kèm dòng và thanh tiến độ của bước đang chạy.
 *
 * @param props - các ô, dòng tiến độ, tỉ lệ
 * @returns dải bước
 */
export function StepStrip({ steps, line, fraction }: StepStripProps) {
  const percentDone = Math.round((fraction ?? 0) * PERCENT);

  return (
    <section aria-label="Tiến độ dựng video" className="space-y-3">
      <ol className="flex flex-wrap gap-2">
        {steps.map((step) => (
          <li key={step.label} data-state={step.state} aria-current={step.state === StripState.Run ? "step" : undefined} className={`rounded-full px-4 py-2 text-sm ${PILL_CLASS[step.state]}`}>
            {PILL_MARK[step.state]}{step.label}
          </li>
        ))}
      </ol>
      {line && (
        <div className="space-y-2">
          <p role="status" className="text-base">{line} <span className="text-sm text-muted">· tự cập nhật</span></p>
          {fraction !== null && (
            <div className="h-1.5 overflow-hidden rounded bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={PERCENT} aria-valuenow={percentDone} aria-label="Tiến độ bước đang chạy">
              <div className="h-full bg-btn" style={{ width: `${percentDone}%` }} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
