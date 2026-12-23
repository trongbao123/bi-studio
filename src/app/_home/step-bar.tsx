"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { FlowStepState } from "@/lib/home/enums/FlowStepState.enum";
import { StateTone } from "@/lib/home/enums/StateTone.enum";
import type { FlowStep, FlowStepProgress } from "@/lib/home/flow-steps";
import { CARD_ICON_SIZE, STEP_CURRENT_TEXT, STEP_DONE_TEXT, STEP_FAILED_TEXT, STEP_TODO_TEXT, STEPS_TOGGLE_LABEL } from "./constants/home-view.constant";

/** Chữ mô tả từng trạng thái bước trong danh sách tám bước. */
const STEP_STATE_TEXT: Record<FlowStepState, string> = {
  [FlowStepState.Done]: STEP_DONE_TEXT,
  [FlowStepState.Current]: STEP_CURRENT_TEXT,
  [FlowStepState.Failed]: STEP_FAILED_TEXT,
  [FlowStepState.Todo]: STEP_TODO_TEXT,
};

/** Dữ liệu thanh bước của một thẻ việc. */
interface StepBarProps {
  /** Tám bước kèm trạng thái. */
  steps: FlowStep[];
  /** Bước hiện tại trên tổng. */
  progress: FlowStepProgress;
  /** Nhãn trạng thái của bước hiện tại. */
  statusLabel: string;
  /** Màu nhãn trạng thái; mặc định trung tính. */
  tone?: StateTone;
  /** Mở sẵn danh sách tên tám bước; mặc định gập. */
  isInitiallyOpen?: boolean;
}

/**
 * Thanh tiến trình tám đoạn kèm dòng "Bước N/8 · tên", tên tám bước gập sau nút "Xem 8 bước".
 * @param props - tám bước, bước hiện tại, nhãn trạng thái
 * @returns thanh bước
 */
export function StepBar({ steps, progress, statusLabel, tone = StateTone.Neutral, isInitiallyOpen = false }: StepBarProps) {
  const [isOpen, setIsOpen] = useState(isInitiallyOpen);
  const listId = useId();
  const stepText = `Bước ${progress.position}/${progress.total} · ${progress.name}`;
  const summary = `${stepText}. ${statusLabel}`;

  return (
    <div className="ui-stepbar">
      <div className="ui-segs" role="img" aria-label={summary}>
        {steps.map((step) => <i key={`seg-${step.key}`} data-state={step.state} />)}
      </div>
      <p className="ui-stepline"><b>{stepText}</b><span className="ui-stt" data-tone={tone}>{statusLabel}</span></p>
      <button type="button" className="ui-steptoggle" aria-expanded={isOpen} aria-controls={listId} onClick={() => setIsOpen((open) => !open)}>
        {STEPS_TOGGLE_LABEL}<ChevronDown size={CARD_ICON_SIZE} aria-hidden="true" />
      </button>
      {isOpen && (
        <ol id={listId} className="ui-steplist">
          {steps.map((step, index) => (
            <li key={`step-${step.key}`} data-state={step.state}><b>{`${index + 1}. ${step.label}`}</b>{STEP_STATE_TEXT[step.state]}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
