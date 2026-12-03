"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, Position, ReactFlow, type Edge, type Node } from "@xyflow/react";
import { useState, type ReactNode } from "react";
import type { WorkforceRow } from "./workforce-model";

type RoleCanvasProps = {
  groups: ReadonlyMap<string, WorkforceRow[]>;
  renderRole: (row: WorkforceRow) => ReactNode;
};

export default function RoleCanvas({ groups, renderRole }: RoleCanvasProps) {
  const [departmentFilter, setDepartmentFilter] = useState("");
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  let top = 20;
  for (const [department, roles] of groups) {
    if (departmentFilter && department !== departmentFilter) continue;
    const groupId = "department-" + roles[0].department;
    nodes.push({ id: groupId, type: "input", position: { x: 16, y: top }, sourcePosition: Position.Bottom,
      data: { label: department }, style: { width: 150 } });
    roles.forEach((role, index) => {
      nodes.push({ id: role.id, type: "output", position: { x: 16 + (index % 3) * 300, y: top + 66 + Math.floor(index / 3) * 126 },
        targetPosition: Position.Left, data: { label: <div className="nowheel max-h-44 overflow-y-auto">{renderRole(role)}</div> }, style: { width: 260, textAlign: "left", padding: 12 } });
      edges.push({ id: groupId + "-" + role.id, source: groupId, target: role.id, type: "smoothstep" });
    });
    top += 66 + Math.ceil(roles.length / 3) * 126;
  }
  return <section className="min-w-0 space-y-2">
    <nav aria-label="Lọc theo phòng ban" className="flex flex-wrap gap-1.5">
      {["", ...groups.keys()].map((department) => <button type="button" key={department}
        aria-pressed={departmentFilter === department} onClick={() => setDepartmentFilter(department)}
        className="rounded-md border border-border bg-surface-1 px-2.5 py-1.5 text-sm hover:border-cyan-400 focus-visible:outline-2 aria-pressed:border-cyan-400 aria-pressed:text-cyan-300">
        {department || "Tất cả"}
      </button>)}
    </nav>
    <div aria-label="Sơ đồ nhân sự theo phòng ban" className="h-[65dvh] min-h-96 w-full overflow-hidden rounded-lg border border-border">
    <ReactFlow key={departmentFilter} nodes={nodes} edges={edges} colorMode="dark" nodesDraggable={false} nodesConnectable={false}
      defaultViewport={{ x: 8, y: 12, zoom: 1 }} minZoom={0.1} maxZoom={1.8} proOptions={{ hideAttribution: true }}>
      <Background gap={24} /><Controls showInteractive={false} />
    </ReactFlow>
  </div></section>;
}
