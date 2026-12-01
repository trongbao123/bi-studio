"use client";

import { getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { memo } from "react";
import type { EdgeTone } from "@/lib/flow/edges";

/** `dock`: dây ngắn từ thẻ cha tới chip — mảnh hơn, không có hạt sáng chạy. */
export type FlowEdgeData = { tone: EdgeTone; dock?: boolean };

/** Hai đầu dải màu của dây theo trạng thái (nguồn → đích). */
const GRADIENT: Record<EdgeTone, [string, string]> = {
  run: ["#7c5cff", "#22d3ee"],
  done: ["#4fd1a5", "#4fd1a5"],
  error: ["#f05252", "#fb7185"],
  quota: ["#d4a84b", "#fbbf24"],
  idle: ["#8d8ca3", "#8d8ca3"],
};

/**
 * Dây của cây: bezier mượt, dải màu theo trạng thái. Đang chạy: nền sáng + hạt sáng chảy dọc dây (CSS thuần, tắt khi giảm chuyển động);
 * xong: jade tĩnh; chưa tới: nét đứt mờ. Gradient dùng toạ độ thật (userSpaceOnUse) nên dây thẳng đứng cũng có màu.
 */
function FlowEdgeImpl({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<FlowEdgeData>>) {
  const tone = data?.tone ?? "idle";
  const dock = Boolean(data?.dock);
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: dock ? 0.4 : 0.32 });
  const [from, to] = GRADIENT[tone];
  const gid = `fe-${id}`;
  const idle = tone === "idle";
  return (
    <g>
      <defs>
        <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={sourceX} y1={sourceY} x2={targetX} y2={targetY}>
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      {!idle && !dock && <path d={path} fill="none" stroke={`url(#${gid})`} strokeWidth={9} strokeLinecap="round" opacity={tone === "run" ? 0.2 : 0.1} />}
      <path
        d={path}
        fill="none"
        stroke={`url(#${gid})`}
        strokeWidth={dock ? 1.4 : idle ? 1.8 : 2.6}
        strokeLinecap="round"
        strokeDasharray={idle ? (dock ? "2 5" : "5 7") : undefined}
        opacity={idle ? (dock ? 0.4 : 0.5) : dock ? 0.7 : 0.95}
        style={{ transition: "opacity .5s ease" }}
      />
      {tone === "run" && !dock && (
        <>
          <path d={path} pathLength={100} fill="none" className="edge-comet" />
          <path d={path} pathLength={100} fill="none" className="edge-comet" style={{ animationDelay: "-1.1s" }} />
        </>
      )}
    </g>
  );
}

export const FlowEdge = memo(FlowEdgeImpl);

export const edgeTypes = { flow: FlowEdge };
