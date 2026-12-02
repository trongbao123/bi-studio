"use client";

import { Activity, ChevronDown, LayoutGrid, List, Network, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useState } from "react";
import type { CrewRoleId } from "@/lib/crew/roster";
import { filterWorkforce, readWorkforceControls, sortWorkforce, workforceSelection, type WorkforceRow } from "./workforce-model";

import { inspectorHref, workforceEntryHref } from "./workforce-inspector-model";

const VIEWS = [
  { id: "live", label: "Trực tiếp", icon: Activity },
  { id: "table", label: "Bảng", icon: List },
  { id: "cards", label: "Thẻ", icon: LayoutGrid },
  { id: "org", label: "Sơ đồ", icon: Network },
] as const;

const CONTROL_STYLE = "rounded-md border border-border bg-surface-1 px-2.5 py-2 text-sm focus-visible:outline-accent-2";

type WorkforceProps = { rows: WorkforceRow[]; runningTotal: number; blockedVideoCount: number };

export function Workforce({ rows, runningTotal, blockedVideoCount }: WorkforceProps) {
  const params = useSearchParams();
  const controls = readWorkforceControls(params);
  const [selected, setSelected] = useState<ReadonlySet<CrewRoleId>>(() => new Set());
  const [collapsedDepartments, setCollapsedDepartments] = useState<ReadonlySet<string>>(() => new Set());
  const matching = filterWorkforce(rows, controls);
  const visible = sortWorkforce(controls.view === "live" ? matching.filter(({ active }) => active) : matching, controls.sort);
  const selectable = controls.view === "table" || controls.view === "org"
    ? visible.filter(({ departmentLabel }) => !collapsedDepartments.has(departmentLabel))
    : visible;
  const visibleSelection = workforceSelection(selected, selectable);
  const allVisibleSelected = selectable.length > 0 && visibleSelection.length === selectable.length;

  function updateControl(key: string, value: string, defaultValue: string) {
    const next = new URLSearchParams(window.location.search);
    if (value === defaultValue) next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    window.history.replaceState(null, "", `/studio/crew${query ? `?${query}` : ""}`);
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
  return (
    <section aria-label="Ma trận nhân sự" className="space-y-3">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-sm [&>:last-child]:col-span-2 sm:grid-cols-5 sm:[&>:last-child]:col-span-1">
        <Metric label="Vai trong đoàn" value={rows.length} />
        <Metric label="Lượt đang chạy" value={runningTotal} tone="text-accent-2" />
        <Metric label="Lượt chờ chạy" value={rows.reduce((sum, { queued }) => sum + (queued ?? 0), 0)} />
        <Metric label="Video chờ xử lý" value={blockedVideoCount} tone="text-amber-400" />
        <Metric label="Lượt lỗi · 7 ngày" value={rows.reduce((sum, { failed7d }) => sum + (failed7d ?? 0), 0)} tone="text-red-400" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Cách hiển thị" className="flex rounded-md border border-border bg-surface-1 p-0.5">
          {VIEWS.map(({ id, icon: Icon, label }) => (
            <button key={id} type="button" onClick={() => updateControl("view", id, "table")} aria-pressed={controls.view === id} className="flex items-center gap-1.5 rounded px-2 py-1.5 text-xs text-muted hover:text-foreground aria-pressed:bg-surface-3 aria-pressed:text-foreground">
              <Icon className="size-3.5" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <label className="flex min-w-40 flex-1 items-center gap-2 rounded-md border border-border bg-surface-1 px-3 focus-within:border-accent-2">
          <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="sr-only">Tìm nhân sự</span>
          <input type="search" value={controls.search} onChange={(event) => updateControl("q", event.target.value, "")} placeholder="Tìm vai, phòng ban hoặc AI…" className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" />
        </label>
        <select aria-label="Trạng thái" value={controls.status} onChange={(event) => updateControl("status", event.target.value, "all")} className={CONTROL_STYLE}>
          <option value="all">Mọi trạng thái</option>
          <option value="active">Đang làm</option>
          <option value="problem">Có sự cố</option>
          <option value="idle">Rảnh</option>
        </select>
        <select aria-label="Sắp xếp" value={controls.sort} onChange={(event) => updateControl("sort", event.target.value, "activity")} className={CONTROL_STYLE}>
          <option value="activity">Ưu tiên hoạt động</option>
          <option value="role">Tên vai</option>
          <option value="jobs">Số lượt</option>
          <option value="duration">Thời lượng</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <p role="status">{visible.length} / {rows.length} vai</p>
        {selectable.length > 0 && <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={allVisibleSelected} onChange={(event) => selectRoles(selectable.map(({ id }) => id), event.target.checked)} />
          Chọn {selectable.length} vai hiện tại
        </label>}
        {visibleSelection.length > 0 && <BulkSelection rows={selectable.filter(({ id }) => visibleSelection.includes(id))} clear={() => setSelected(new Set())} />}
      </div>
      {visible.length === 0 && <p className="rounded-md border border-border bg-surface-1 p-8 text-center text-sm text-muted">
        {controls.view === "live" ? "Không có vai đang chạy phù hợp bộ lọc." : "Không tìm thấy vai phù hợp."}
      </p>}
      {visible.length > 0 && controls.view === "table" && (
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
                const expanded = !collapsedDepartments.has(department);
                return <Fragment key={department}>
                  <tr className="bg-surface-2/60">
                    <td colSpan={9} className="p-0">
                      <button type="button" aria-expanded={expanded} onClick={() => toggleDepartment(department)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-muted hover:text-foreground">
                        <ChevronDown className={`size-3.5 shrink-0 ${expanded ? "" : "-rotate-90"}`} aria-hidden="true" />
                        {department}
                        <span className="text-[11px] font-normal tabular-nums">{roles.length} vai</span>
                      </button>
                    </td>
                  </tr>
                  {expanded && roles.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-2 has-[[aria-current=true]]:bg-surface-2">
                      <td className="pl-3">{selectionBox(row)}</td>
                      <th scope="row" className="px-3 py-2.5 font-normal"><RoleName row={row} href={roleLink(row)} current={params.get("role") === row.id} /></th>
                      <td className="max-w-40 break-words px-3 py-2.5"><Worker row={row} /></td>
                      <td className="px-3 py-2.5"><CurrentWork row={row} /></td>
                      <td className="px-3 py-2.5 tabular-nums">{row.queued ?? 0}</td>
                      <td className="px-3 py-2.5 tabular-nums">{row.failed7d ?? 0}</td>
                      <td className="px-3 py-2.5 tabular-nums">{row.jobs7d}</td>
                      <td className="px-3 py-2.5 tabular-nums">{successLabel(row)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{durationLabel(row)}</td>
                    </tr>
                  ))}
                </Fragment>;
              })}
            </tbody>
          </table>
        </div>
      )}
      {visible.length > 0 && (controls.view === "cards" || controls.view === "live") && (
        <ul className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
          {visible.map((row) => <li key={row.id} className="space-y-2 rounded-md border border-border bg-surface-1 p-3">
            <div className="flex items-start justify-between gap-2"><RoleName row={row} href={roleLink(row)} current={params.get("role") === row.id} />{selectionBox(row)}</div>
            <Worker row={row} />
            <CurrentWork row={row} />
            <p className="border-t border-border pt-2 text-xs text-muted">{row.jobs7d} lượt · {successLabel(row)} thành công · {durationLabel(row)} TB</p>
            <p className="text-xs text-muted">{row.queued ?? 0} chờ chạy · {row.failed7d ?? 0} lỗi trong 7 ngày</p>
          </li>)}
        </ul>
      )}
      {controls.view === "org" && groups.size > 0 && <ul aria-label="Cơ cấu theo phòng ban" className="grid items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {[...groups].map(([department, roles]) => <li key={department} className="rounded-md border border-border bg-surface-1 p-3">
          <button type="button" aria-expanded={!collapsedDepartments.has(department)} onClick={() => toggleDepartment(department)} className="group flex w-full items-center gap-2 rounded-sm text-left text-sm font-medium focus-visible:outline-accent-2">
            <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-muted group-aria-expanded:rotate-0" aria-hidden="true" />
            <span className="flex-1">{department}</span>
            <span className="text-xs font-normal tabular-nums text-muted">{roles.length}</span>
          </button>
          {!collapsedDepartments.has(department) && <ul className="ml-2 mt-2 space-y-2 border-l border-border pl-3">
            {roles.map((row) => <li className="flex items-start justify-between gap-2" key={row.id}><RoleName row={row} href={roleLink(row)} current={params.get("role") === row.id} />{selectionBox(row)}</li>)}
          </ul>}
        </li>)}
      </ul>}
    </section>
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

function Metric({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return <div className="min-w-0 bg-surface-1 px-3 py-2">
    <p className="text-xs text-muted">{label}</p>
    <p className={`mt-0.5 text-base font-semibold tabular-nums ${value ? tone : ""}`}>{value}</p>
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

function durationLabel({ averageSeconds }: WorkforceRow) {
  if (averageSeconds == null) return "—";
  return averageSeconds < 60 ? `${Math.round(averageSeconds)} giây` : `${(averageSeconds / 60).toFixed(1)} phút`;
}
