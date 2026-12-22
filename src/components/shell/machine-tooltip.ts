import type { RenderingNow } from "@/lib/live/types";
import type { MachineAlert } from "./machine-alert";
import { MACHINE_IDLE_TEXT, MACHINE_WAITING_TEXT, TOOLTIP_SEPARATOR } from "./constants/shell.constant";
import { MachineDot } from "./enums/MachineDot.enum";

/** Dữ liệu tooltip ô máy. */
export interface MachineTooltipInput {
  /** Video đang dựng; null khi không dựng. */
  rendering: RenderingNow | null;
  /** Số video chờ dựng. */
  queued: number;
  /** Cảnh báo; không có khi ổn. */
  alert?: MachineAlert | null;
}

/**
 * Câu mô tả máy cho tooltip khi menu thu gọn: "Máy đang dựng Ch.39 · 58%".
 * @param input - video đang dựng, hàng chờ và cảnh báo
 * @returns câu tooltip
 */
export function machineTooltipOf({ rendering, queued, alert }: MachineTooltipInput): string {
  const parts = [machineStateText(rendering, queued)];
  if (alert) {
    parts.push(alert.text);
  }

  return parts.join(TOOLTIP_SEPARATOR);
}

/**
 * Phần mô tả trạng thái máy trong tooltip.
 * @param rendering - video đang dựng
 * @param queued - số video chờ
 * @returns câu trạng thái
 */
function machineStateText(rendering: RenderingNow | null, queued: number): string {
  if (rendering) {
    const base = `Máy đang dựng Ch.${rendering.number}`;
    const hasPercent = rendering.pct !== null;

    return hasPercent ? `${base}${TOOLTIP_SEPARATOR}${rendering.pct}%` : base;
  }

  const hasQueue = queued > 0;

  return hasQueue ? `${MACHINE_WAITING_TEXT}${TOOLTIP_SEPARATOR}hàng chờ ${queued}` : MACHINE_IDLE_TEXT;
}

/**
 * Màu chấm trạng thái của ô máy: cảnh báo trước, rồi đang chạy, còn lại rảnh.
 * @param input - video đang dựng và cảnh báo
 * @returns màu chấm
 */
export function machineDotOf({ rendering, alert }: Pick<MachineTooltipInput, "rendering" | "alert">): MachineDot {
  if (alert) {
    return MachineDot.Alert;
  }

  return rendering ? MachineDot.Run : MachineDot.Idle;
}
