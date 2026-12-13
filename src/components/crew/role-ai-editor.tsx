"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { saveCrewOverrideAction } from "@/app/studio/actions";
import type { RoleJobView } from "@/lib/crew/overrides";
import type { CrewRoleId } from "@/lib/crew/roster";

type RoleAiEditorProps = { role: CrewRoleId; jobs: RoleJobView[]; optional: boolean; initialEnabled: boolean; initialClipLimit?: number };

/**
 * Cấu hình một nhân sự AI: bật/tắt (vai `optional`), trần clip (Video Artist) và chuỗi AI hiệu lực của từng việc vai phụ trách
 * (đọc từ cùng resolver với backend; sửa chuỗi ở trang Thống kê AI theo việc). Lưu qua `saveCrewOverrideAction`.
 */
export function RoleAiEditor({ role, jobs, optional, initialEnabled, initialClipLimit = 0 }: RoleAiEditorProps) {
  const persisted = { enabled: initialEnabled, limit: initialClipLimit };
  const revision = JSON.stringify(persisted);
  const [draft, setDraft] = useState<{ revision: string; enabled: boolean; limit: number } | null>(null);
  const { enabled, limit } = draft ?? persisted;
  const stale = draft !== null && draft.revision !== revision;
  const change = (patch: Partial<typeof persisted>) => setDraft((previous) => ({ revision, ...persisted, ...previous, ...patch }));
  const [result, setResult] = useState<ActionState>({});
  const [saving, start] = useTransition();
  const canSave = optional || role === "video-artist";

  const save = () => start(async () => {
    const saved = await saveCrewOverrideAction({ role, enabled: optional ? enabled : undefined, limit: role === "video-artist" ? limit : undefined });
    setResult(saved);
    if (saved.ok) setDraft(null);
  });

  return (
    <fieldset disabled={saving} className="min-w-0 space-y-4">
      {optional && (
        <label className="flex min-h-12 items-center gap-2.5 text-base">
          <input type="checkbox" checked={enabled} onChange={(e) => change({ enabled: e.target.checked })} className="h-4 w-4 accent-accent-2" />
          Bật vai này trên trang Quy trình
        </label>
      )}
      {role === "video-artist" && <label className="grid max-w-48 gap-1 text-sm">
        Số clip tối đa mỗi video
        <input aria-label="Số clip tối đa mỗi video" type="number" min="0" step="1" value={limit} onChange={(event) => {
          const clipLimit = event.target.valueAsNumber;
          if (Number.isSafeInteger(clipLimit) && clipLimit >= 0) change({ limit: clipLimit });
          else if (!event.target.value) change({ limit: 0 });
        }} />
      </label>}
      {jobs.length === 0 && <p className="text-sm text-muted">Vai này không dùng chuỗi AI văn bản — AI cụ thể nằm ở mục Công cụ.</p>}
      {jobs.length > 0 && (
        <p className="text-sm text-muted">Sửa chuỗi AI của từng việc ở <Link href="/studio/ai" className="inline-flex min-h-11 items-center underline underline-offset-2">trang AI theo việc</Link>.</p>
      )}
      {jobs.length > 0 && (
        <ul className="space-y-2">
          {jobs.map(({ job, label, chain }) => (
            <li key={job} className="rounded-xl border border-border bg-surface-1 p-2.5">
              <span className="block text-sm font-medium text-muted">{label}</span>
              <span className="block text-base">{chain}</span>
            </li>
          ))}
        </ul>
      )}
      {canSave && (
        <div className="flex flex-wrap items-center gap-3 pt-2">
          {stale && <div role="status">Cấu hình đã đổi trong khi bạn chỉnh sửa. <button type="button" onClick={() => setDraft(null)} className="underline">Dùng cấu hình mới</button></div>}
          <button type="button" onClick={save} disabled={saving || stale} className="btn-primary min-h-12 max-sm:w-full">
            {saving ? "Đang lưu…" : "Lưu"}
          </button>
          {!saving && result.error && (
            <span role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-sm text-rose-200">{result.error}</span>
          )}
          {!saving && result.ok && (
            <span role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-sm text-emerald-200">{result.ok}</span>
          )}
        </div>
      )}
    </fieldset>
  );
}
