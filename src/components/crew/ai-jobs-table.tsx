"use client";

import { Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { jobById } from "@/lib/ai/jobs";
import { AiJobRouteEditor, selectableProviders } from "./ai-job-route-editor";
import type { AiJobRow, AiJobsView } from "./ai-jobs-model";

const EDIT_ICON_SIZE = 16;
const CELL = "px-3 py-2 align-top";
const NUMERIC = `${CELL} whitespace-nowrap text-right tabular-nums`;

function SourceBadge({ row }: { row: AiJobRow }) {
  if (row.kind === "local") return <span className="chip chip-idle !text-sm">Engine cố định</span>;
  if (row.source === "override") return <span className="chip chip-warn !text-sm">Đã sửa</span>;
  return <span className="chip chip-idle !text-sm">Mặc định</span>;
}

function JobCells({ row, open, onEdit }: { row: AiJobRow; open: boolean; onEdit: () => void }) {
  return (
    <>
      <td className={`${CELL} min-w-44`}>
        <span className="block font-medium">{row.label}</span>
        <span className="mt-0.5 block text-sm text-muted">{row.job}</span>
      </td>
      <td className={`${CELL} min-w-56`}>
        <span className="block text-base">{row.chainText}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5"><SourceBadge row={row} />{row.warnings.map((warning) => <span key={warning} className="text-sm text-amber-200">{warning}</span>)}</span>
      </td>
      <td className={NUMERIC}>{row.usage.calls}</td>
      <td className={NUMERIC} title="Lượt lỗi / lượt chạm giới hạn gói">{row.usage.failures} / {row.usage.quotaHits}</td>
      <td className={NUMERIC}>{row.usage.tokens}</td>
      <td className={NUMERIC}>{row.usage.cost}</td>
      <td className={NUMERIC}>{row.usage.gpu}</td>
      <td className={NUMERIC}>{row.usage.avgDuration}</td>
      <td className={`${CELL} sticky right-0 whitespace-nowrap border-l border-border bg-surface-2 text-right`}>
        {row.editable
          ? <button type="button" className="btn-secondary inline-flex min-h-11 items-center gap-1.5" aria-expanded={open} aria-label={`Sửa chuỗi AI: ${row.label}`} onClick={onEdit}><Pencil size={EDIT_ICON_SIZE} aria-hidden="true" /> Sửa</button>
          : <span className="text-sm text-muted">Không sửa</span>}
      </td>
    </>
  );
}

const openRow = (rows: AiJobRow[], editing: string | null) => rows.find((row) => row.job === editing);

/** Khung sửa chuỗi đặt NGOÀI vùng cuộn ngang của bảng để dùng được trên điện thoại. */
function EditorPanel({ row, onClose }: { row: AiJobRow; onClose: () => void }) {
  const def = jobById(row.job);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [row.job]);
  return (
    <div ref={panel} className="scroll-mt-20 border-t border-border bg-white/[.02] p-3">
      <AiJobRouteEditor key={row.job} job={row.job} label={row.label} routes={row.routes} defaultRoutes={[...def.chain]} allowedProviders={selectableProviders(def.allowedProviders)} allowOpus={row.allowOpus} onClose={onClose} />
    </div>
  );
}

/** Bảng việc AI: chuỗi hiệu lực (cùng resolver với backend), số liệu thống kê, sửa chuỗi tại chỗ. Cuộn ngang trong khung, không tràn trang. */
export function AiJobsTable({ view }: { view: AiJobsView }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="min-w-0 space-y-5">
      {view.groups.map((group) => (
        <section key={group.group} aria-labelledby={`group-${group.group}`} className="glass overflow-hidden rounded-2xl">
          <h2 id={`group-${group.group}`} className="border-b border-white/10 px-4 py-2.5 text-xl font-bold">{group.label} <span className="text-base font-normal text-muted">{group.rows.length} việc</span></h2>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[68rem] text-left text-sm">
              <thead className="bg-white/[.04] text-sm font-semibold text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2">Việc</th>
                  <th scope="col" className="px-3 py-2">Chuỗi AI hiệu lực</th>
                  <th scope="col" className="px-3 py-2 text-right">Lượt</th>
                  <th scope="col" className="px-3 py-2 text-right">Lỗi / hết quota</th>
                  <th scope="col" className="px-3 py-2 text-right">Token vào / ra</th>
                  <th scope="col" className="px-3 py-2 text-right">Chi phí quy đổi API</th>
                  <th scope="col" className="px-3 py-2 text-right">GPU</th>
                  <th scope="col" className="px-3 py-2 text-right">Thời gian TB / lượt</th>
                  <th scope="col" className="sticky right-0 border-l border-border bg-surface-2 px-3 py-2"><span className="sr-only">Sửa</span></th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row) => {
                  const open = editing === row.job;
                  return (
                    <tr key={row.job} className="border-t border-border hover:bg-white/[.03]">
                      <JobCells row={row} open={open} onEdit={() => setEditing(open ? null : row.job)} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {openRow(group.rows, editing) && <EditorPanel row={openRow(group.rows, editing)!} onClose={() => setEditing(null)} />}
        </section>
      ))}
    </div>
  );
}
