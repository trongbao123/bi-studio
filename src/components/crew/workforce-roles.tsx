import { ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CrewRoleId } from "@/lib/crew/roster";
import type { WorkforceRow } from "./workforce-model";

type WorkforceRolesProps = {
  groups: ReadonlyMap<string, WorkforceRow[]>;
  collapsed: ReadonlySet<string>;
  selectedRole?: CrewRoleId;
  onToggle: (department: string) => void;
  roleLink: (row: WorkforceRow) => string;
  selectionBox: (row: WorkforceRow) => ReactNode;
};

/** Render the compact department list, with its latest work and exact current inspector entry. */
export function WorkforceRoles({ groups, collapsed, selectedRole, onToggle, roleLink, selectionBox }: WorkforceRolesProps) {
  return (
    <div className="overflow-hidden rounded-md border border-border bg-surface-1 lg:max-h-[min(63dvh,46rem)] lg:overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface-2 px-3 py-2 text-xs font-medium text-muted">
        <span>Vai trò / Công việc</span>
        <span>Chờ</span>
      </div>
      {[...groups].map(([department, roles]) => (
        <section key={department} className="border-b border-border last:border-0">
          <button type="button" aria-expanded={!collapsed.has(department)} onClick={() => onToggle(department)} className="group flex w-full items-center gap-2 border-b border-border bg-surface-2 px-3 py-2 text-left text-xs font-semibold text-muted hover:text-foreground">
            <ChevronDown className="size-3.5 shrink-0 -rotate-90 group-aria-expanded:rotate-0" aria-hidden="true" />
            <span className="flex-1">{department}</span>
            <span className="font-normal tabular-nums">{roles.length} vai</span>
          </button>
          {!collapsed.has(department) && <ul className="divide-y divide-border">
            {roles.map((row) => <li key={row.id} className={`grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-l-2 pl-2 ${compactRoleTone(row, selectedRole)}`}>
              {selectionBox(row)}
              <Link href={roleLink(row)} aria-current={selectedRole === row.id ? "true" : undefined} prefetch={false} scroll={false} className="flex min-w-0 items-center gap-2 py-2.5 pr-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-semibold"><RoleDot row={row} />{row.title}</p>
                  {row.currentJob && <p className="mt-0.5 truncate text-xs text-muted">{row.currentJob.summary ?? row.currentJob.title ?? "Đang thực thi"}</p>}
                  <p className="mt-0.5 truncate text-xs text-muted">{row.currentWorker ?? row.primaryAi}</p>
                </div>
                <RoleSignal row={row} />
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted" aria-label={`${row.queued ?? 0} lượt chờ`}>{row.queued ?? 0}</span>
                <ChevronRight size={15} aria-hidden="true" className="shrink-0 text-muted" />
              </Link>
            </li>)}
          </ul>}
        </section>
      ))}
    </div>
  );
}

function compactRoleTone(row: WorkforceRow, selectedRole?: CrewRoleId) {
  if (row.id === selectedRole) return "border-cyan-400 bg-cyan-400/12 text-cyan-100";
  if (row.active) return "border-cyan-400/40 bg-cyan-400/[.035] hover:bg-cyan-400/8";
  return "border-transparent hover:bg-surface-2";
}

function RoleDot({ row }: { row: WorkforceRow }) {
  let color = "bg-muted";
  if (row.active) color = "bg-cyan-400";
  else if (row.issue || row.bottleneck) color = "bg-amber-400";
  return <span className={`size-1.5 shrink-0 rounded-full ${color}`} aria-hidden="true" />;
}

function RoleSignal({ row }: { row: WorkforceRow }) {
  if (row.active) return <span className="whitespace-nowrap rounded border border-cyan-400/30 bg-cyan-400/10 px-1.5 py-0.5 text-xs text-cyan-300">Đang chạy</span>;
  if (row.issue) return <span className="whitespace-nowrap text-xs text-amber-300">{row.issue === "failed" ? "Lượt cuối lỗi" : "Bị trả"}</span>;
  if (row.queued) return <span className="whitespace-nowrap text-xs text-muted">Chờ chạy</span>;
  return <span className="whitespace-nowrap text-xs text-muted">Rảnh</span>;
}
