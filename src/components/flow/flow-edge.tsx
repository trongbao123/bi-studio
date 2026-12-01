"use client";

import { getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { memo } from "react";
import type { EdgeTone } from "@/lib/flow/edges";

/** `dock`: dây ngắn từ thẻ cha tới chip — mảnh hơn, không có hạt sáng chạy. */
export type FlowEdgeData = { tone: EdgeTone; dock?: boolean };

/** Một màu mảnh cho mỗi trạng thái: đang chạy = cyan, xong = jade mờ, còn lại (kể cả lỗi / chờ quota — lỗi đã hiện ở thẻ) = trắng mờ. */
const STROKE: Record<EdgeTone, string> = {
  run: "#22d3ee",
  done: "rgba(79,209,165,.5)",
  error: "rgba(255,255,255,.22)",
  quota: "rgba(255,255,255,.22)",
  idle: "rgba(255,255,255,.16)",
};

/**
 * Dây của cây: bezier mảnh một màu theo trạng thái. Chỉ dây đang chạy có một hạt sáng chảy dọc (CSS thuần, tắt khi giảm chuyển động);
 * chưa tới: nét đứt mờ.
 */
function FlowEdgeImpl({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<FlowEdgeData>>) {
  const tone = data?.tone ?? "idle";
  const dock = Boolean(data?.dock);
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: dock ? 0.4 : 0.32 });
  const idle = tone === "idle";
  return (
    <g>
      <path d={path} fill="none" stroke={STROKE[tone]} strokeWidth={dock ? 1 : 1.5} strokeLinecap="round" strokeDasharray={idle ? "4 6" : undefined} style={{ transition: "stroke .4s ease" }} />
      {tone === "run" && !dock && <path d={path} className="edge-flow edge-flow-run" />}
    </g>
  );
}

export const FlowEdge = memo(FlowEdgeImpl);

export const edgeTypes = { flow: FlowEdge };
