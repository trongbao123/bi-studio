"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { saveJobRoutesAction } from "@/app/studio/ai/actions";
import { Select } from "@/components/ui/select";
import type { AiJobId } from "@/lib/ai/jobs";
import { isMeteredProvider, PROVIDERS, type ProviderId, type Route } from "@/lib/ai/routing";

const ICON_SIZE = 18;
const MAX_ROUTES = 8;
const DEFAULT_NEW_PROVIDER: ProviderId = "codex-cli";

export type AiJobRouteEditorProps = {
  job: AiJobId;
  label: string;
  /** Chuỗi hiệu lực hiện tại (từ resolver). */
  routes: Route[];
  /** Chuỗi mặc định của bảng việc, để nút "Về mặc định". */
  defaultRoutes: Route[];
  /** Chỉ các nhà cung cấp việc này được dùng (đã bỏ tuyến API trả phí). */
  allowedProviders: ProviderId[];
  allowOpus: boolean;
  onClose: () => void;
};

const sameRoutes = (a: readonly Route[], b: readonly Route[]) => a.length === b.length && a.every((route, index) => route.provider === b[index].provider && route.model === b[index].model);

/** Nhà cung cấp chọn được cho một việc: bỏ tuyến trả phí, giữ danh sách `allowedProviders` của việc nếu có. */
export function selectableProviders(allowed?: readonly ProviderId[]): ProviderId[] {
  return PROVIDERS.map((provider) => provider.id).filter((id) => !isMeteredProvider(id) && (!allowed || allowed.includes(id)));
}

function move<T>(rows: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= rows.length) return rows;
  const next = [...rows];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Sửa chuỗi AI của một việc: thứ tự, model, thêm/xoá tuyến, về mặc định. Chính sách kiểm lại ở server (`saveJobRoutesAction`). */
export function AiJobRouteEditor({ job, label, routes, defaultRoutes, allowedProviders, allowOpus, onClose }: AiJobRouteEditorProps) {
  const [rows, setRows] = useState<Route[]>(routes);
  const [result, setResult] = useState<ActionState>({});
  const [saving, startSaving] = useTransition();
  const dirty = !sameRoutes(rows, routes);
  const providerOptions = allowedProviders.map((id) => ({ value: id, label: PROVIDERS.find((provider) => provider.id === id)?.label ?? id }));
  const nextProvider = allowedProviders.includes(DEFAULT_NEW_PROVIDER) ? DEFAULT_NEW_PROVIDER : allowedProviders[0];

  const save = () => startSaving(async () => {
    const saved = await saveJobRoutesAction({ job, routes: rows });
    setResult(saved);
  });

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-1 p-3 sm:p-4">
      <p className="text-base font-semibold">Chuỗi AI cho “{label}”</p>
      {!allowOpus && <p className="text-sm text-muted">Việc này không dùng Claude Opus (chỉ dành cho việc quan trọng); chọn Sonnet hoặc Haiku.</p>}
      <ol className="space-y-2">
        {rows.map((route, index) => {
          const models = PROVIDERS.find((provider) => provider.id === route.provider)?.models ?? [];
          return (
            <li key={index} className="grid gap-2 sm:grid-cols-[minmax(12rem,18rem)_minmax(10rem,1fr)_auto] sm:items-center">
              <Select
                value={route.provider}
                aria-label={`Hãng AI, tuyến ${index + 1}`}
                options={providerOptions}
                onChange={(provider) => setRows(rows.map((item, at) => (at === index ? { provider: provider as ProviderId, model: "" } : item)))}
                className="!min-h-11 !w-full min-w-0"
              />
              <input
                list={`models-${job}-${route.provider}`}
                value={route.model}
                aria-label={`Model, tuyến ${index + 1}`}
                placeholder="model mặc định của gói"
                onChange={(event) => setRows(rows.map((item, at) => (at === index ? { ...item, model: event.target.value } : item)))}
                className="field min-h-11 min-w-0"
              />
              <datalist id={`models-${job}-${route.provider}`}>{models.map((model) => <option key={model} value={model} />)}</datalist>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary grid min-h-11 min-w-11 place-items-center" aria-label="Đưa lên" disabled={index === 0} onClick={() => setRows(move(rows, index, -1))}><ArrowUp size={ICON_SIZE} /></button>
                <button type="button" className="btn-secondary grid min-h-11 min-w-11 place-items-center" aria-label="Đưa xuống" disabled={index === rows.length - 1} onClick={() => setRows(move(rows, index, 1))}><ArrowDown size={ICON_SIZE} /></button>
                <button type="button" className="btn-secondary grid min-h-11 min-w-11 place-items-center" aria-label="Xoá tuyến" disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, at) => at !== index))}><X size={ICON_SIZE} /></button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        {rows.length < MAX_ROUTES && (
          <button type="button" className="btn-secondary inline-flex min-h-11 items-center gap-1.5" onClick={() => setRows([...rows, { provider: nextProvider, model: "" }])}>
            <Plus size={ICON_SIZE} aria-hidden="true" /> Thêm tuyến
          </button>
        )}
        <button type="button" className="btn-secondary min-h-11" disabled={sameRoutes(rows, defaultRoutes)} onClick={() => setRows(defaultRoutes)}>Về mặc định</button>
        <span className="flex-1" />
        <button type="button" className="btn-secondary min-h-11" onClick={onClose}>Đóng</button>
        <button type="button" className="btn-primary min-h-11" disabled={!dirty || saving} onClick={save}>{saving ? "Đang lưu…" : "Lưu"}</button>
      </div>
      {!saving && result.error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-sm text-rose-200">{result.error}</p>}
      {!saving && result.ok && <p role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-sm text-emerald-200">{result.ok} Job đang chạy nhận chuỗi mới trong tối đa 60 giây.</p>}
    </div>
  );
}
