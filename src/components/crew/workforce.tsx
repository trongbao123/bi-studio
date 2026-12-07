"use client";

import { Activity, ChevronDown, ChevronRight, CircleAlert, Clock3, LayoutGrid, List, Network, Search, Table2, TriangleAlert, UsersRound } from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import type { CrewRoleId } from "@/lib/crew/roster";
import { filterWorkforce, readWorkforceControls, sortWorkforce, workforceSelection, type WorkforceControls, type WorkforceLiveRun, type WorkforceRow } from "./workforce-model";

import { WorkforceRoles } from "./workforce-roles";
import { inspectorHref, workforceEntryHref } from "./workforce-inspector-model";

const RoleCanvas = dynamic(() => import("./role-canvas"), { ssr: false, loading: () => <p role="status">Đang tải sơ đồ nhân sự…</p> });

const VIEWS = [
  { id: "roles", label: "Vai trò", icon: List },
  { id: "live", label: "Trực tiếp", icon: Activity },
  { id: "table", label: "Bảng", icon: Table2 },
  { id: "cards", label: "Luồng nhân sự", icon: LayoutGrid },
  { id: "org", label: "Sơ đồ", icon: Network },
] as const;

const CONTROL_STYLE = "rounded-md border border-border bg-surface-1 px-2.5 py-2 text-sm focus-visible:outline-accent-2";

type WorkforceProps = {
  rows: WorkforceRow[];
  runningTotal: number;
  blockedVideoCount: number;
  bottleneck?: { role: CrewRoleId; title: string; seconds: number };
  liveRuns: WorkforceLiveRun[];
  liveTruncated: boolean;
  selectedRole?: CrewRoleId;
  selectedRun?: string | string[];
  children: ReactNode;
};

function workforceScope(rows: WorkforceRow[], controls: WorkforceControls, department: string) {
  const matching = filterWorkforce(rows, controls);
  const departments = [...new Set(matching.map(row => row.departmentLabel))];
  const scoped = controls.view === "cards" && departments.includes(department)
    ? matching.filter(row => row.departmentLabel === department) : matching;
  const visible = sortWorkforce(scoped, controls.sort);
  return { departments, visible, department };
}

/** Compose Workforce filters, view-specific lists, and the server-owned inspector selection. */
export function Workforce({ rows, runningTotal, blockedVideoCount, bottleneck, liveRuns, liveTruncated, selectedRole, selectedRun, children }: WorkforceProps) {
  const params = useSearchParams();
  const controls = readWorkforceControls(params);
  const [selected, setSelected] = useState<ReadonlySet<CrewRoleId>>(() => new Set());
  const [collapsedDepartments, setCollapsedDepartments] = useState<ReadonlySet<string>>(() => new Set());
  const { departments, visible, department } = workforceScope(rows, controls, params.get("department") ?? "");
  const visibleRoleIds = new Set(visible.map(({ id }) => id));
  const visibleRuns = liveRuns.filter((run) => {
    if (!visibleRoleIds.has(run.role)) return false;
    if (controls.status === "active") return run.status === "running";
    if (controls.status === "idle") return false;
    return true;
  });
  const selectedVisible = controls.view === "live" ? [] : visible;
  const selectable = controls.view === "table" || controls.view === "org" || controls.view === "roles"
    ? selectedVisible.filter(({ departmentLabel }) => !collapsedDepartments.has(departmentLabel))
    : selectedVisible;
  const visibleSelection = workforceSelection(selected, selectable);
  const allVisibleSelected = selectable.length > 0 && visibleSelection.length === selectable.length;

  function updateControl(key: string, value: string, defaultValue: string) {
    const next = new URLSearchParams(window.location.search);
    if (value === defaultValue) next.delete(key);
    else next.set(key, value);
    if (!next.has("view")) next.set("view", "roles");
    window.history.replaceState(null, "", `/studio/crew?${next.toString()}`);
  }

  function selectRoles(ids: CrewRoleId[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function roleLink(row: WorkforceRow) {
    return workforceEntryHref(params, row);
  }

  function selectionBox(row: WorkforceRow) {
    return <input type="checkbox" aria-label={`Chọn ${row.title}`} checked={selected.has(row.id)} onChange={(event) => selectRoles([row.id], event.target.checked)} />;
  }

  const groups = new Map<string, WorkforceRow[]>();
  for (const row of visible) {
    const department = groups.get(row.departmentLabel) ?? [];
    department.push(row);
    groups.set(row.departmentLabel, department);
  }

  function toggleDepartment(department: string) {
    setCollapsedDepartments((previous) => {
      const next = new Set(previous);
      if (next.has(department)) next.delete(department);
      else next.add(department);
      return next;
    });
  }
  const rolesById = new Map(rows.map((row) => [row.id, row]));
  return (
    <section aria-label="Ma trận nhân sự" className="min-w-0 space-y-3">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        <Metric label="Nhân sự" value={rows.length} icon={UsersRound} />
        <Metric label="Đang chạy" value={runningTotal} icon={Activity} tone="text-cyan-300" />
        <Metric label="Chờ việc" value={rows.reduce((sum, { queued }) => sum + (queued ?? 0), 0)} icon={Clock3} tone="text-amber-300" />
        <Metric label="Lỗi · 7 ngày" icon={CircleAlert} value={rows.reduce((sum, { failed7d }) => sum + (failed7d ?? 0), 0)} tone="text-red-400"
          detail={blockedVideoCount > 0 ? <Link href="/studio/inbox?view=approvals" className="hover:underline">{blockedVideoCount} video chờ xử lý</Link> : undefined} />
      </div>
      {bottleneck && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-amber-400/25 bg-amber-400/8 px-3 py-2.5 text-xs">
        <TriangleAlert className="size-4 shrink-0 text-amber-400" aria-hidden="true" />
        <span className="font-semibold text-amber-300">Nút thắt 7 ngày</span>
        <Link href={inspectorHref(params, { role: bottleneck.role, tab: "performance" })} prefetch={false} scroll={false} className="font-semibold hover:underline">{bottleneck.title}</Link>
        <span className="text-muted">Tổng thời gian đo được {durationLabel(bottleneck.seconds, "total")}</span>
      </div>}
      <WorkforceToolbar controls={controls} onChange={updateControl} />
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <p role="status">{controls.view === "live" ? `${visibleRuns.length} lượt` : `${visible.length} / ${rows.length} vai`}</p>
        {selectable.length > 0 && <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={allVisibleSelected} onChange={(event) => selectRoles(selectable.map(({ id }) => id), event.target.checked)} />
          Chọn {selectable.length} vai hiện tại
        </label>}
        {visibleSelection.length > 0 && <BulkSelection rows={selectable.filter(({ id }) => visibleSelection.includes(id))} clear={() => setSelected(new Set())} />}
      </div>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-2">
          {controls.view !== "live" && visible.length === 0 && <p className="rounded-md border border-border bg-surface-1 p-8 text-center text-sm text-muted">Không tìm thấy vai phù hợp.</p>}
          {controls.view === "roles" && visible.length > 0 && <WorkforceRoles groups={groups} collapsed={collapsedDepartments}
            selectedRole={selectedRole} onToggle={toggleDepartment} roleLink={roleLink} selectionBox={selectionBox} />}
          {controls.view === "live" && (
            <LiveRunList runs={visibleRuns} truncated={liveTruncated} roles={rolesById} query={params} selectedRole={selectedRole} selectedRun={selectedRun} />
          )}
          {visible.length > 0 && controls.view === "table" && <WorkforceTable groups={groups} collapsed={collapsedDepartments}
            selectedRole={selectedRole} onToggle={toggleDepartment} roleLink={roleLink} selectionBox={selectionBox} />}
          {visible.length > 0 && controls.view === "cards" && (
            <RoleCanvas key={[controls.search, controls.status, controls.sort, department].join("|")} groups={groups} departments={departments}
              department={departments.includes(department) ? department : ""} onDepartment={(value) => updateControl("department", value, "")} renderRole={(row) =>
              <CanvasRole row={row} href={roleLink(row)} current={selectedRole === row.id} checkbox={selectionBox(row)} />} />
          )}
          {controls.view === "org" && groups.size > 0 && <ul aria-label="Cơ cấu theo phòng ban" className="grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {[...groups].map(([department, roles]) => <li key={department} className="rounded-md border border-border bg-surface-1 p-3">
              <button type="button" aria-expanded={!collapsedDepartments.has(department)} onClick={() => toggleDepartment(department)} className="group flex w-full items-center gap-2 rounded-sm text-left text-sm font-medium focus-visible:outline-accent-2">
                <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-muted group-aria-expanded:rotate-0" aria-hidden="true" />
                <span className="flex-1">{department}</span>
                <span className="text-xs font-normal tabular-nums text-muted">{roles.length}</span>
              </button>
              {!collapsedDepartments.has(department) && <ul className="ml-2 mt-2 space-y-2 border-l border-border pl-3">
                {roles.map((row) => <li className="flex items-start justify-between gap-2" key={row.id}><RoleName row={row} href={roleLink(row)} current={selectedRole === row.id} />{selectionBox(row)}</li>)}
              </ul>}
            </li>)}
          </ul>}
        </div>
        {(controls.view !== "cards" || params.has("role")) && children}
      </div>
    </section>
  );
}

type WorkforceTableProps = {
  groups: ReadonlyMap<string, WorkforceRow[]>;
  collapsed: ReadonlySet<string>;
  selectedRole?: CrewRoleId;
  onToggle: (department: string) => void;
  roleLink: (row: WorkforceRow) => string;
  selectionBox: (row: WorkforceRow) => ReactNode;
};

function WorkforceTable({ groups, collapsed, selectedRole, onToggle, roleLink, selectionBox }: WorkforceTableProps) {
  return (
    <div className="overflow-auto rounded-md border border-border bg-surface-1 lg:max-h-[min(55dvh,40rem)]" role="region" aria-label="Bảng nhân sự có thể cuộn ngang" tabIndex={0}>
      <table className="w-full min-w-[44rem] text-left text-sm">
        <caption className="sr-only">Danh sách vai trong đoàn phim</caption>
        <thead className="sticky top-0 z-10 border-b border-border bg-surface-2 text-xs text-muted">
          <tr>
            <th scope="col" className="w-8"><span className="sr-only">Chọn</span></th>
            {["Vai", "AI chính / dự phòng", "Đang làm", "Chờ", "Lỗi · 7 ngày", "Lượt · 7 ngày", "Thành công", "TB / lượt"].map((label) => <th scope="col" key={label} className="px-3 py-2 font-medium last:whitespace-nowrap">{label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {[...groups].map(([department, roles]) => {
            const expanded = !collapsed.has(department);
            return <Fragment key={department}>
              <tr className="bg-surface-2/60">
                <td colSpan={9} className="p-0">
                  <button type="button" aria-expanded={expanded} onClick={() => onToggle(department)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-muted hover:text-foreground">
                    <ChevronDown className={`size-3.5 shrink-0 ${expanded ? "" : "-rotate-90"}`} aria-hidden="true" />
                    {department}
                    <span className="text-[11px] font-normal tabular-nums">{roles.length} vai</span>
                  </button>
                </td>
              </tr>
              {expanded && roles.map((row) => (
                <tr key={row.id} className="hover:bg-surface-2 has-[[aria-current=true]]:bg-surface-2">
                  <td className="pl-3">{selectionBox(row)}</td>
                  <th scope="row" className="px-3 py-2.5 font-normal"><RoleName row={row} href={roleLink(row)} current={selectedRole === row.id} /></th>
                  <td className="max-w-40 break-words px-3 py-2.5"><Worker row={row} /></td>
                  <td className="px-3 py-2.5"><CurrentWork row={row} /></td>
                  <td className="px-3 py-2.5 tabular-nums">{row.queued ?? 0}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.failed7d ?? 0}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.jobs7d}</td>
                  <td className="px-3 py-2.5 tabular-nums">{successLabel(row)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{durationLabel(row.averageSeconds)}</td>
                </tr>
              ))}
            </Fragment>;
          })}
        </tbody>
      </table>
    </div>
  );
}

type WorkforceToolbarProps = {
  controls: WorkforceControls;
  onChange: (key: string, value: string, defaultValue: string) => void;
};

function WorkforceToolbar({ controls, onChange }: WorkforceToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-1 p-2">
      <label className="flex min-w-40 flex-1 basis-full items-center sm:basis-auto gap-2 rounded-md border border-border bg-surface-1 px-3 focus-within:border-accent-2">
        <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <span className="sr-only">Tìm nhân sự</span>
        <input type="search" value={controls.search} onChange={(event) => onChange("q", event.target.value, "")} placeholder="Tìm vai, phòng ban hoặc AI…" className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" />
      </label>
      <select aria-label="Trạng thái" value={controls.status} onChange={(event) => onChange("status", event.target.value, "all")} className={CONTROL_STYLE}>
        <option value="all">Mọi trạng thái</option>
        <option value="active">Đang làm</option>
        <option value="problem">Có sự cố</option>
        <option value="idle">Rảnh</option>
      </select>
      <select aria-label="Sắp xếp" value={controls.sort} onChange={(event) => onChange("sort", event.target.value, "activity")} className={CONTROL_STYLE}>
        <option value="activity">Ưu tiên hoạt động</option>
        <option value="role">Tên vai</option>
        <option value="jobs">Số lượt</option>
        <option value="duration">Thời lượng</option>
      </select>
      <div role="group" aria-label="Cách hiển thị" className="flex max-w-full shrink-0 overflow-x-auto rounded-md border border-border bg-surface-1 p-0.5">
        {VIEWS.map(({ id, icon: Icon, label }) => (
          <button key={id} type="button" onClick={() => onChange("view", id, "roles")} aria-pressed={controls.view === id} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1.5 text-xs text-muted hover:text-foreground aria-pressed:bg-surface-3 aria-pressed:text-foreground">
            <Icon className="size-3.5" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function BulkSelection({ rows, clear }: { rows: WorkforceRow[]; clear: () => void }) {
  const [error, setError] = useState(false);
  async function copySelection() {
    try {
      await navigator.clipboard.writeText(rows.map(({ title, departmentLabel, jobs7d }) => `${title}\t${departmentLabel}\t${jobs7d}`).join("\n"));
      setError(false);
    } catch {
      setError(true);
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <span>Đã chọn {rows.length}</span>
    <button type="button" onClick={copySelection} className="text-accent-2 hover:underline">Sao chép danh sách</button>
    <button type="button" onClick={clear} className="hover:underline">Bỏ chọn</button>
    {error && <span role="alert">Không thể sao chép.</span>}
  </div>;
}

type MetricProps = { label: string; value: number; tone?: string; icon: typeof Activity; detail?: ReactNode };

function Metric({ label, value, tone = "text-foreground", icon: Icon, detail }: MetricProps) {
  return <div className="flex min-w-0 items-start gap-2.5 rounded-md border border-border bg-surface-2 px-3 py-2.5">
    <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden="true" />
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-0.5 text-lg font-semibold tabular-nums ${value ? tone : ""}`}>{value}</p>
      {detail && <p className="text-xs text-muted">{detail}</p>}
    </div>
  </div>;
}

type LiveRunListProps = {
  runs: WorkforceLiveRun[];
  truncated: boolean;
  roles: ReadonlyMap<CrewRoleId, WorkforceRow>;
  query: Pick<URLSearchParams, "toString">;
  selectedRole?: CrewRoleId;
  selectedRun?: string | string[];
};

function LiveRunList({ runs, truncated, roles, query, selectedRole, selectedRun }: LiveRunListProps) {
  if (!runs.length && !truncated) {
    return <p className="rounded-md border border-border bg-surface-1 p-8 text-center text-sm text-muted">Không có lượt đang chạy hoặc chờ phù hợp.</p>;
  }
  return <div className="rounded-md border border-border bg-surface-1 p-2 lg:max-h-[min(63dvh,46rem)] lg:overflow-y-auto">
    <ul className="space-y-2" aria-label="Lượt thực thi">
      {runs.map((run) => {
        const running = run.status === "running";
        const current = selectedRole === run.role && selectedRun === String(run.id);
        return <li key={run.id}>
          <Link href={inspectorHref(query, { role: run.role, tab: "execution", runId: run.id })} prefetch={false} scroll={false}
            aria-current={current ? "true" : undefined} className="flex min-w-0 items-center gap-2 rounded-md border border-border px-3 py-2.5 hover:bg-surface-2 aria-current:border-cyan-400/50 aria-current:bg-cyan-400/10">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{roles.get(run.role)?.title ?? run.role} <span className="text-xs tabular-nums text-muted">#{run.id}</span></p>
              <p className="mt-0.5 truncate text-xs text-muted">{run.summary ?? run.title ?? run.model ?? "Chưa ghi chi tiết"}</p>
              {run.percent !== null && <progress aria-label="Tiến độ tạo ảnh" value={run.percent} max={100} className="mt-1.5 block h-1 w-full appearance-none overflow-hidden rounded bg-surface-3 [&::-moz-progress-bar]:bg-cyan-400 [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:bg-cyan-400" />}
            </div>
            <div className={`shrink-0 text-right text-xs ${running ? "text-cyan-300" : "text-muted"}`}>
              <p>{running ? "Đang chạy" : "Chờ chạy"}</p>
              {run.percent !== null && <p className="mt-0.5 tabular-nums">{run.percent}%</p>}
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
          </Link>
        </li>;
      })}
    </ul>
    {truncated && <Link href="/studio/tasks" className="block border-t border-border px-3 py-2 text-xs text-accent-2 hover:underline">Xem toàn bộ công việc</Link>}
  </div>;
}

type CanvasRoleProps = { row: WorkforceRow; href: string; current: boolean; checkbox: ReactNode };

function CanvasRole({ row, href, current, checkbox }: CanvasRoleProps) {
  const detail = row.currentJob?.title ?? row.primaryAi;
  return <div className="flex items-start gap-2">
    <Link href={href} prefetch={false} scroll={false} aria-current={current ? "true" : undefined}
      className="min-w-0 flex-1 rounded text-left hover:text-cyan-200 focus-visible:outline-2 aria-current:text-cyan-300">
      <strong className="block truncate text-sm">{row.title}</strong>
      <span className={row.active ? "text-cyan-300" : "text-muted"}>{row.active ? "Đang chạy" : "Rảnh"}</span>
      {row.issue && <span className="ml-2 text-amber-300">Cần kiểm tra</span>}
      <span className="mt-1 block truncate text-xs text-muted" title={detail}>{detail}</span>
    </Link>
    {checkbox}
  </div>;
}

function RoleName({ row, href, current }: { row: WorkforceRow; href: string; current: boolean }) {
  return <div className="min-w-0 text-sm">
    <Link href={href} aria-current={current ? "true" : undefined} prefetch={false} scroll={false} className="font-medium hover:underline aria-current:text-accent-2">{row.title}</Link>
    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
      {row.departmentLabel}
      {row.issue && row.issueRunId !== undefined && <IssueLink role={row.id} runId={row.issueRunId} failed={row.issue === "failed"} /> }
      {row.bottleneck && <span className="chip chip-warn">Nút thắt</span>}
    </div>
  </div>;
}

function IssueLink({ role, runId, failed }: { role: CrewRoleId; runId: number; failed: boolean }) {
  const query = useSearchParams();
  return <Link className="chip chip-warn hover:underline" prefetch={false} scroll={false} href={inspectorHref(query, { role, runId, tab: "execution" })}>
    {failed ? "Lượt cuối lỗi" : "Lượt cuối bị trả"}
  </Link>;
}

function Worker({ row }: { row: WorkforceRow }) {
  return <div className="text-xs">
    <span>{row.primaryAi}</span>
    {row.fallbackAi && <span className="mt-0.5 block text-muted">Dự phòng · {row.fallbackAi}</span>}
    {row.active && <span className="mt-0.5 block text-muted">{row.currentWorker ?? "Chưa ghi model"}</span>}
  </div>;
}

function CurrentWork({ row }: { row: WorkforceRow }) {
  if (!row.active) return <span className="text-xs text-muted">Rảnh</span>;
  const job = row.currentJob;
  return <div className="min-w-0 text-xs">
    <span className="text-accent-2">● Đang chạy</span>
    {job?.videoId && job.title && <Link href={`/videos/${job.videoId}`} prefetch={false} className="mt-0.5 block hover:underline">{job.title}</Link>}
    {job?.summary && <p className="mt-0.5 line-clamp-2 text-muted">{job.summary}</p>}
  </div>;
}

function successLabel({ successes, attempts }: WorkforceRow) {
  return attempts ? `${Math.round((successes ?? 0) / attempts * 100)}%` : "—";
}

const SECONDS_PER_HOUR = 3600;

function durationLabel(averageSeconds: number | null | undefined, display: "average" | "total" = "average") {
  if (averageSeconds == null) return "—";
  if (display === "total" && averageSeconds >= SECONDS_PER_HOUR) {
    return `${(averageSeconds / SECONDS_PER_HOUR).toFixed(1)} giờ`;
  }
  return averageSeconds < 60 ? `${Math.round(averageSeconds)} giây` : `${(averageSeconds / 60).toFixed(1)} phút`;
}
