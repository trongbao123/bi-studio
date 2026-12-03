"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, Position, ReactFlow, type Edge, type Node } from "@xyflow/react";
import type { ReactNode } from "react";
import type { WorkforceRow } from "./workforce-model";

type RoleCanvasProps = {
  departments: string[];
  department: string;
  onDepartment: (department: string) => void;
  groups: ReadonlyMap<string, WorkforceRow[]>;
  renderRole: (row: WorkforceRow) => ReactNode;
};

export default function RoleCanvas({ groups, departments, department: selectedDepartment, onDepartment, renderRole }: RoleCanvasProps) {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  let top = 20;
  for (const [department, roles] of groups) {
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
      {["", ...departments].map((department) => <button type="button" key={department}
        aria-pressed={selectedDepartment === department} onClick={() => onDepartment(department)}
        className="rounded-md border border-border bg-surface-1 px-2.5 py-1.5 text-sm hover:border-cyan-400 focus-visible:outline-2 aria-pressed:border-cyan-400 aria-pressed:text-cyan-300">
        {department || "Tất cả"}
      </button>)}
    </nav>
    <div aria-label="Sơ đồ nhân sự theo phòng ban" style={{ height: "max(24rem, 65dvh)" }} className="w-full overflow-hidden rounded-lg border border-border">
    <ReactFlow nodes={nodes} edges={edges} colorMode="dark" nodesDraggable={false} nodesConnectable={false}
      defaultViewport={{ x: 8, y: 12, zoom: 1 }} minZoom={0.1} maxZoom={1.8} proOptions={{ hideAttribution: true }}>
      <Background gap={24} /><Controls showInteractive={false} />
    </ReactFlow>
  </div></section>;
}
