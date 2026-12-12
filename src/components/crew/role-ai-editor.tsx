"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { saveCrewOverrideAction } from "@/app/studio/actions";
import { BrandIcon, type BrandId } from "@/components/brand-icons";
import { Select, type SelectProps } from "@/components/ui/select";
import { PROVIDERS, type ProviderId, type Route } from "@/lib/ai/routing";
import type { CrewRoleId } from "@/lib/crew/roster";

const BRAND_BY_PROVIDER: Record<ProviderId, BrandId> = Object.fromEntries(PROVIDERS.map((p) => [p.id, p.brand])) as Record<ProviderId, BrandId>;
const PROVIDER_OPTIONS = PROVIDERS.filter(({ id }) => id !== "gemini").map((p) => ({ value: p.id, label: p.label }));
/** Chuỗi AI của một vai tối đa bấy nhiêu nấc dự phòng — đủ cho chính + vài dự phòng, giống `AiRoutingEditor`. */
const MAX_ROUTES = 6;
const DEFAULT_MODEL_LABEL = "(mặc định)";

function modelOptions(providerId: ProviderId) {
  const models = PROVIDERS.find((p) => p.id === providerId)?.models ?? [];
  return [{ value: "", label: DEFAULT_MODEL_LABEL }, ...models.map((m) => ({ value: m, label: m }))];
}

function moveRoute(routes: Route[], index: number, direction: -1 | 1): Route[] {
  const target = index + direction;
  if (target < 0 || target >= routes.length) return routes;
  const next = [...routes];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

type RoleAiEditorProps = { role: CrewRoleId; initialRoutes: Route[]; hasTextChain: boolean; optional: boolean; initialEnabled: boolean; initialClipLimit?: number; inDrawer?: boolean };

/**
 * Chỉnh chuỗi AI (chính + dự phòng, kéo thứ tự) và bật/tắt (vai `optional`) của một nhân sự AI — hồ sơ
 * `/studio/crew/[role]` (spec §10). `hasTextChain = false` (vai vẽ ảnh/giọng đọc/code, xem TSDoc
 * `CrewRole.models`) thì không có gì để chỉnh chuỗi AI — chỉ còn nút bật/tắt (nếu vai `optional`). Lưu qua
 * `saveCrewOverrideAction`, gửi nguyên trạng thái chuỗi AI hiện có trên form (action tự bỏ phần trùng mặc định).
 */
export function RoleAiEditor({ role, initialRoutes, hasTextChain, optional, initialEnabled, initialClipLimit = 0, inDrawer = false }: RoleAiEditorProps) {
  const persisted = { routes: initialRoutes, enabled: initialEnabled, limit: initialClipLimit };
  const revision = JSON.stringify(persisted);
  const [draft, setDraft] = useState<{ revision: string; routes: Route[]; enabled: boolean; limit: number } | null>(null);
  const { routes, enabled, limit } = draft ?? persisted;
  const stale = draft !== null && draft.revision !== revision;
  const change = (patch: Partial<typeof persisted>) => setDraft(previous => ({
    revision, ...persisted, ...previous, ...patch,
  }));
  const setRoutes = (next: Route[]) => change({ routes: next });
  const setEnabled = (next: boolean) => change({ enabled: next });
  const setLimit = (next: number) => change({ limit: next });
  const [result, setResult] = useState<ActionState>({});
  const [saving, start] = useTransition();

  const updateRoute = (index: number, patch: Partial<Route>) => setRoutes(routes.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const save = () => start(async () => {
    const saved = await saveCrewOverrideAction({ role, models: routes, enabled: optional ? enabled : undefined, limit: role === "video-artist" ? limit : undefined });
    setResult(saved);
    if (saved.ok) setDraft(null);
  });

  if (!hasTextChain && !optional) return <p className="text-sm text-muted">Vai này không dùng chuỗi AI văn bản — AI cụ thể nằm ở mục Công cụ.</p>;

  return (
    <fieldset disabled={saving} className="min-w-0 space-y-4">
      {optional && (
        <label className="flex min-h-12 items-center gap-2.5 text-base">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4 accent-accent-2" />
          Bật vai này trên trang Quy trình
        </label>
      )}
      {role === "video-artist" && <label className="grid max-w-48 gap-1 text-sm">
        Số clip tối đa mỗi video
        <input aria-label="Số clip tối đa mỗi video" type="number" min="0" step="1" value={limit} onChange={(event) => {
          const clipLimit = event.target.valueAsNumber;
          if (Number.isSafeInteger(clipLimit) && clipLimit >= 0) setLimit(clipLimit);
          else if (!event.target.value) setLimit(0);
        }} />
      </label>}
      {!hasTextChain && <p className="text-sm text-muted">Vai này không dùng chuỗi AI văn bản — AI cụ thể nằm ở mục Công cụ.</p>}
      {hasTextChain && (
        <>
          <ol className="space-y-2.5">
            {routes.map((route, index) => (
              <li key={index} className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border bg-surface-1 p-2.5">
                <span className="basis-full text-sm font-medium text-muted">{index === 0 ? "AI chính" : `Dự phòng ${index}`}</span>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[.04]">
                  <BrandIcon id={BRAND_BY_PROVIDER[route.provider]} size={18} />
                </span>
                <RoleRouteSelect
                  native={inDrawer}
                  value={route.provider}
                  aria-label="Hãng AI"
                  onChange={(provider) => updateRoute(index, { provider: provider as ProviderId, model: "" })}
                  options={PROVIDER_OPTIONS}
                  className="!w-full sm:!w-44 sm:shrink-0"
                />
                <RoleRouteSelect native={inDrawer} value={route.model} aria-label="Model" onChange={(model) => updateRoute(index, { model })} options={modelOptions(route.provider)} className="min-w-0 flex-1 basis-40" />
                <div className="ml-auto flex shrink-0 gap-1">
                  <button type="button" onClick={() => setRoutes(moveRoute(routes, index, -1))} disabled={index === 0} className="btn-secondary grid !size-11 place-items-center !p-0" aria-label="Đưa lên">
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" onClick={() => setRoutes(moveRoute(routes, index, 1))} disabled={index === routes.length - 1} className="btn-secondary grid !size-11 place-items-center !p-0" aria-label="Đưa xuống">
                    <ArrowDown size={15} />
                  </button>
                  <button type="button" disabled={routes.length <= 1} onClick={() => setRoutes(routes.filter((_, i) => i !== index))} className="btn-secondary grid !size-11 place-items-center !p-0" aria-label="Xoá">
                    <X size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {routes.length < MAX_ROUTES && (
            <button type="button" onClick={() => setRoutes([...routes, { provider: "gemini-cli", model: "" }])} className="flex min-h-12 items-center gap-1.5 text-base text-muted hover:text-foreground">
              <Plus size={15} /> Thêm AI dự phòng
            </button>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        {stale && <div role="status">Cấu hình đã đổi trong khi bạn chỉnh sửa. <button type="button" onClick={() => setDraft(null)} className="underline">Dùng cấu hình mới</button></div>}
        <button type="button" onClick={save} disabled={saving || stale} className="btn-primary min-h-12 max-sm:w-full">
          {saving ? "Đang lưu…" : "Lưu"}
        </button>
        {!saving && result.error && (
          <span role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-sm text-rose-200">
            {result.error}
          </span>
        )}
        {!saving && result.ok && (
          <span role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-sm text-emerald-200">
            {result.ok}
          </span>
        )}
      </div>
    </fieldset>
  );
}


type RoleRouteSelectProps = Pick<SelectProps, "value" | "onChange" | "options" | "className" | "aria-label"> & { native: boolean };

function RoleRouteSelect({ native, ...props }: RoleRouteSelectProps) {
  if (!native) return <Select {...props} />;
  // The shared Select portals to document.body, which is inert while the drawer is modal.
  return (
    <select
      aria-label={props["aria-label"]}
      className={`field ${props.className ?? ""}`}
      value={props.value}
      onChange={(event) => props.onChange?.(event.target.value)}
    >
      {props.options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
    </select>
  );
}
