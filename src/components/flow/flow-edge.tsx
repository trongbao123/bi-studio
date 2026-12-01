"use client";

import { getSmoothStepPath, type Edge, type EdgeProps } from "@xyflow/react";
import type { EdgeTone } from "@/lib/flow/edges";

export type FlowEdgeData = { tone: EdgeTone };

const STROKE: Record<EdgeTone, string> = { run: "rgba(34,211,238,.45)", done: "rgba(52,211,153,.55)", error: "rgba(251,113,133,.6)", quota: "rgba(251,191,36,.55)", idle: "rgba(148,163,255,.2)" };

/**
 * Dây chính của cây (đi dọc, smoothstep). Đang chạy: nền sáng cyan + nét đứt cyan chảy dọc dây (CSS, tự tắt khi prefers-reduced-motion);
 * xong: xanh tĩnh; chưa tới: xám mờ. Đổi màu có chuyển sắc để không giật.
 */
export function FlowEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<FlowEdgeData>>) {
  const tone = data?.tone ?? "idle";
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 18 });
  return (
    <g>
      <path d={path} fill="none" strokeWidth={3} strokeLinecap="round" opacity={tone === "idle" ? 0.6 : 1} style={{ stroke: STROKE[tone], transition: "stroke .5s ease, opacity .5s ease" }} />
      {tone === "run" && (
        <>
          <path d={path} fill="none" className="edge-glow" style={{ stroke: "var(--accent-2)" }} />
          <path d={path} fill="none" className="edge-dash" />
        </>
      )}
    </g>
  );
}

export const edgeTypes = { flow: FlowEdge };
