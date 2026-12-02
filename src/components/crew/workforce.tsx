"use client";

import { LayoutGrid, List, Network, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Department } from "@/lib/crew/roster";
import { filterWorkforce, type WorkforceRow, type WorkforceStatus } from "./workforce-model";

const VIEWS = [
  { id: "table", label: "Bảng", icon: List },
  { id: "cards", label: "Thẻ", icon: LayoutGrid },
  { id: "org", label: "Sơ đồ", icon: Network },
] as const;

const STATUSES: { id: WorkforceStatus; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "active", label: "Đang làm" },
  { id: "idle", label: "Rảnh" },
];

/** Giữ chung tìm kiếm và bộ lọc khi chuyển cách hiển thị hoặc mở hồ sơ. */
export function Workforce({ rows }: { rows: WorkforceRow[] }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("table");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<WorkforceStatus>("all");
  const matched = filterWorkforce(rows, { search, status });

  return (
    <section aria-label="Danh sách nhân sự" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface-1 px-3 focus-within:border-accent-2">
          <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="sr-only">Tìm nhân sự</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm vai hoặc AI…" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none" />
        </label>
        <div className="shrink-0">
          <select aria-label="Trạng thái" value={status} onChange={(event) => {
            const selected = STATUSES.find(({ id }) => id === event.target.value);
            if (selected) setStatus(selected.id);
          }} className="rounded-lg border border-border bg-surface-1 px-3 py-2.5 text-sm">
            {STATUSES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <div role="group" aria-label="Cách hiển thị" className="flex rounded-lg border border-border bg-surface-1 p-1">
          {VIEWS.map(({ id, icon: Icon, label }) => (
            <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id} className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-muted hover:text-foreground aria-pressed:bg-surface-3 aria-pressed:text-foreground">
              <Icon className="size-[15px]" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="text-xs text-muted">{matched.length} / {rows.length} vai</p>
      {matched.length === 0 && <div className="rounded-xl border border-border p-8 text-center text-sm text-muted">Không tìm thấy vai phù hợp.</div>}
      {matched.length > 0 && view === "table" && <WorkforceTable rows={matched} />}
      {matched.length > 0 && view === "cards" && <WorkforceGroups rows={matched} />}
      {matched.length > 0 && view === "org" && <WorkforceGroups rows={matched} diagram />}
    </section>
  );
}

function Activity({ row }: { row: WorkforceRow }) {
  return <span className={row.active ? "inline-flex items-center gap-1.5 text-accent-2" : "inline-flex items-center gap-1.5 text-muted"}>
    <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" /> {row.active ? "Đang làm" : "Rảnh"}
  </span>;
}

function Worker({ row }: { row: WorkforceRow }) {
  return <div className="min-w-0 break-words">
    <span>{row.primaryAi}</span>
    {row.active && <span className="mt-0.5 block text-xs text-muted">Đang chạy: {row.currentWorker ?? "Chưa ghi model"}</span>}
  </div>;
}

function WorkforceTable({ rows }: { rows: WorkforceRow[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface-1" role="region" aria-label="Bảng nhân sự có thể cuộn ngang" tabIndex={0}>
      <table className="w-full min-w-[35rem] text-left text-sm">
        <caption className="sr-only">Danh sách vai trong đoàn phim</caption>
        <thead className="border-b border-border bg-surface-2 text-xs text-muted">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Vai</th>
            <th scope="col" className="px-4 py-3 font-medium">AI chính</th>
            <th scope="col" className="px-4 py-3 font-medium">Trạng thái</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Việc / 7 ngày</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-surface-2">
              <th scope="row" className="relative px-4 py-3 font-normal">
                <Link href={`/studio/crew?role=${row.id}`} prefetch={false} scroll={false} className="block font-medium hover:underline">{row.title}</Link>
                <span className="text-xs text-muted">{row.departmentLabel}</span>
                {row.bottleneck && <span className="chip chip-warn ml-2">Nút thắt</span>}
              </th>
              <td className="px-4 py-3"><Worker row={row} /></td>
              <td className="whitespace-nowrap px-4 py-3 text-xs"><Activity row={row} /></td>
              <td className="px-4 py-3 text-right tabular-nums">{row.jobs7d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WorkforceGroups({ rows, diagram = false }: { rows: WorkforceRow[]; diagram?: boolean }) {
  const departments = new Map(rows.map((row) => [row.department, row.departmentLabel]));
  return (
    <div className="space-y-4">
      {diagram && <div className="mx-auto w-fit rounded-lg border border-border bg-surface-2 px-4 py-2.5 text-sm font-semibold">Đoàn phim</div>}
      <ul aria-label={diagram ? "Cơ cấu theo phòng ban" : "Nhân sự theo phòng ban"} className={diagram ? "relative grid auto-rows-min items-start gap-3 before:absolute before:-top-4 before:left-1/2 before:h-4 before:border-l before:border-border md:grid-cols-2 xl:grid-cols-3" : "space-y-6"}>
        {[...departments].map(([department, label]) => <DepartmentGroup key={department} label={label} department={department} rows={rows} diagram={diagram} />)}
      </ul>
    </div>
  );
}

function DepartmentGroup({ department, label, rows, diagram }: { department: Department; label: string; rows: WorkforceRow[]; diagram: boolean }) {
  return (
    <li className={diagram ? "space-y-3 rounded-xl border border-border bg-surface-1 p-3" : "space-y-3"}>
      <h2 className="text-sm font-semibold">{label}</h2>
      <ul className={diagram ? "space-y-2 border-l border-border pl-3" : "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
        {rows.filter((row) => row.department === department).map((row) => (
          <li key={row.id}>
            <Link href={`/studio/crew?role=${row.id}`} prefetch={false} scroll={false} className="block space-y-2 rounded-lg border border-border bg-surface-1 p-3 text-sm hover:bg-surface-2">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">{row.title}</span>
                {row.bottleneck && <span className="chip chip-warn">Nút thắt</span>}
              </div>
              <div className="text-xs text-muted"><Worker row={row} /></div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                <Activity row={row} />
                <span className="text-muted">{row.jobs7d} việc / 7 ngày</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
