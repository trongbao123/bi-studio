import { TriangleAlert } from "lucide-react";
import { PERCENT } from "../timeline/constants/timeline.constant";
import { StripState } from "../timeline/enums/StripState.enum";
import type { StripStep } from "../timeline/step-strip";
import { JUMP_TO_RETELL_LABEL, STRIP_ICON_SIZE } from "./constants/workbench.constant";
import { WorkbenchTone } from "./enums/WorkbenchTone.enum";
import type { StatusStripView } from "./status-strip";

/** Lớp CSS của một bước theo trạng thái. */
const STEP_CLASS: Record<StripState, string> = {
  [StripState.Done]: "wb-step wb-done",
  [StripState.Run]: "wb-step wb-now",
  [StripState.Wait]: "wb-step",
  [StripState.Error]: "wb-step wb-err",
};

/**
 * Sáu bước dựng, bước đang chạy nhấp nháy, bước lỗi đỏ.
 *
 * @param props - Các bước.
 * @returns Danh sách bước.
 */
function StepList({ steps }: { steps: StripStep[] }) {
  return (
    <ol className="wb-steps" aria-label="Sáu bước dựng video">
      {steps.map((step) => (
        <li key={step.label} className={STEP_CLASS[step.state]} aria-current={step.state === StripState.Run ? "step" : undefined}><b />{step.label}</li>
      ))}
    </ol>
  );
}

/** Dữ liệu dải trạng thái. */
export interface WorkbenchStatusBarProps {
  /** Nội dung dải đã chọn. */
  view: StatusStripView;
  /** Việc chạy khi bấm lối tắt tới câu cần đọc lại đầu tiên, null khi không có câu nào. */
  onJumpToRetell: (() => void) | null;
}

/**
 * Dải trạng thái 34px dưới thanh trên: tiến độ dựng, lượt xuất, lỗi hoặc lý do khoá.
 *
 * @param props - Nội dung dải và lối tắt tới câu cần đọc lại.
 * @returns Dải; không vẽ gì khi không có gì đáng báo.
 */
export function WorkbenchStatusBar({ view, onJumpToRetell }: WorkbenchStatusBarProps) {
  if (view.tone === null) return null;

  const percent = view.fraction === null ? null : Math.round(view.fraction * PERCENT);
  const tone = view.tone === WorkbenchTone.Done ? WorkbenchTone.Run : view.tone;

  return (
    <div className={`wb-strip wb-${tone}`} role="status">
      {view.steps && <StepList steps={view.steps} />}
      {view.steps && <span className="wb-spacer" />}
      {!view.steps && <TriangleAlert size={STRIP_ICON_SIZE} aria-hidden="true" />}
      <span>{view.message}</span>
      {!view.steps && <span className="wb-spacer" />}
      {onJumpToRetell && view.tone === WorkbenchTone.Warn && <button type="button" className="wb-link" onClick={onJumpToRetell}>{JUMP_TO_RETELL_LABEL}</button>}
      {percent !== null && (
        <>
          <div className="wb-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={PERCENT} aria-label="Tiến độ bước đang chạy"><i style={{ width: `${percent}%` }} /></div>
          <span className="wb-num">{percent}%</span>
        </>
      )}
    </div>
  );
}
