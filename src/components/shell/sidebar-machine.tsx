"use client";

import { Cpu } from "lucide-react";
import Link from "next/link";
import { useLive } from "@/lib/live/store";
import type { LiveStatus, RenderingNow } from "@/lib/live/types";
import { machineAlertOf, type MachineAlert } from "./machine-alert";
import { machineDotOf, machineTooltipOf } from "./machine-tooltip";
import { MACHINE_HREF, MACHINE_IDLE_TEXT, MACHINE_WAITING_TEXT, PROGRESS_FULL, SIDE_CELL_ICON_SIZE } from "./constants/shell.constant";

/** Dữ liệu ô máy: video đang dựng và số video chờ. */
export interface MachineCardViewProps {
  /** Video đang dựng; null khi không dựng. */
  rendering: RenderingNow | null;
  /** Số video chờ dựng. */
  queued: number;
  /** Cảnh báo hết lượt ảnh hoặc nguồn AI; không có thì ẩn. */
  alert?: MachineAlert | null;
}

/**
 * Ô máy ở chân menu trái: máy rảnh hoặc đang dựng chương nào, phần trăm và hàng chờ.
 * @param props - video đang dựng và hàng chờ
 * @returns ô máy
 */
export function MachineCardView({ rendering, queued, alert }: MachineCardViewProps) {
  const tooltip = machineTooltipOf({ rendering, queued, alert });
  const dot = machineDotOf({ rendering, alert });
  const collapsedMark = <>
    <Cpu size={SIDE_CELL_ICON_SIZE} aria-hidden="true" className="ui-machine-ico" />
    <i className="ui-machine-dot" data-state={dot} aria-hidden="true" />
  </>;
  const alertLink = alert ? <Link href={alert.href} className="ui-machine-alert" data-alert>{alert.text}</Link> : null;

  if (rendering) {
    const percentText = rendering.pct === null ? null : `${rendering.pct}%`;

    return (
      <>
      <Link href={`/videos/${rendering.id}`} className="ui-machine" data-busy="true" aria-label={tooltip}>
        {collapsedMark}
        <span className="ui-machine-row"><span className="ui-pulse" aria-hidden="true" /><b>Máy đang dựng Ch.{rendering.number}</b></span>
        {rendering.pct !== null && <span className="ui-bar" role="progressbar" aria-valuenow={rendering.pct} aria-valuemin={0} aria-valuemax={PROGRESS_FULL}><i style={{ width: `${rendering.pct}%` }} /></span>}
        <small>{percentText ? `${percentText} · ` : ""}hàng chờ {queued}</small>
      </Link>
      {alertLink}
      </>
    );
  }

  const text = queued > 0 ? MACHINE_WAITING_TEXT : MACHINE_IDLE_TEXT;

  return (
    <>
    <Link href={MACHINE_HREF} className="ui-machine" data-busy="false" aria-label={tooltip}>
      {collapsedMark}
      <span className="ui-machine-row"><span className="ui-dot" aria-hidden="true" /><b>{text}</b></span>
      {queued > 0 && <small>hàng chờ {queued}</small>}
    </Link>
    {alertLink}
    </>
  );
}

/**
 * Ô máy có cập nhật realtime qua SSE; lần vẽ đầu dùng trạng thái server.
 * @param props - trạng thái lúc server dựng trang
 * @returns ô máy
 */
export function SidebarMachine({ initial }: { initial: LiveStatus }) {
  const live = useLive();
  const status = live.status ?? initial;

  const alert = machineAlertOf(status);

  return <MachineCardView rendering={status.rendering} queued={status.queued} alert={alert} />;
}
