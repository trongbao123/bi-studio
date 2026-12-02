"use client";

import { PanelRightClose, PanelRightOpen, X } from "lucide-react";
import type { CrewRoleId } from "@/lib/crew/roster";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { INSPECTOR_TABS, INSPECTOR_WIDTH, inspectorHref, inspectorWidth, type InspectorTab } from "./workforce-inspector-model";

const DESKTOP_DOCK = "(min-width: 1024px)";
const WIDTH_KEY = "maton.workforce.inspectorWidth";
const TAB_ORDER = Object.keys(INSPECTOR_TABS) as InspectorTab[];

type DrawerProps = { roleId: CrewRoleId; title: string; tab?: InspectorTab; runId?: number; implicit?: boolean; children: ReactNode };

/** Dock on desktop and present a keyboard-trapped sheet on smaller screens. */
export function WorkforceDrawer({ roleId, title, tab = "overview", runId, implicit = false, children }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const panelId = useId();
  const router = useRouter();
  const [loadingTab, startTabChange] = useTransition();
  const query = useSearchParams();
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState<number>(INSPECTOR_WIDTH.default);

  useEffect(() => {
    const drawer = dialog.current;
    if (!drawer) return;
    const media = window.matchMedia(DESKTOP_DOCK);
    const open = () => {
      if (drawer.open) drawer.close();
      if (media.matches) {
        const priorFocus = document.activeElement;
        drawer.show();
        if (implicit && drawer.contains(document.activeElement)) {
          if (priorFocus instanceof HTMLElement && priorFocus !== document.body) priorFocus.focus({ preventScroll: true });
          else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        }
      } else if (!implicit) drawer.showModal();
    };
    open();
    media.addEventListener("change", open);
    const restoreWidth = window.requestAnimationFrame(() => {
      try { setWidth(inspectorWidth(localStorage.getItem(WIDTH_KEY))); } catch { /* Resizing remains available. */ }
    });
    return () => {
      media.removeEventListener("change", open);
      window.cancelAnimationFrame(restoreWidth);
      drawer.close();
    };
  }, [implicit]);

  function dismiss() {
    dialog.current?.close();
    router.replace(inspectorHref(query, { close: true }), { scroll: false });
  }

  function resize(nextWidth: number) {
    setWidth(nextWidth);
    try { localStorage.setItem(WIDTH_KEY, String(nextWidth)); } catch { /* Local preference is optional. */ }
  }

  function activate(next: InspectorTab) {
    startTabChange(() => router.replace(inspectorHref(query, { role: query.has("role") ? undefined : roleId, tab: next, runId }), { scroll: false }));
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const nextIndex = adjacentTabIndex(event.key, index);
    if (nextIndex === undefined) return;
    event.preventDefault();
    const next = TAB_ORDER[nextIndex];
    tabs.current?.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
    activate(next);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); dismiss(); }
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none min-w-0 overflow-hidden rounded-t-xl border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/60 lg:sticky lg:inset-auto lg:top-24 lg:w-[var(--inspector-width)] lg:max-w-full lg:rounded-xl lg:shadow-none"
      style={{ "--inspector-width": `${width}px` } as CSSProperties}
    >
      <div className="flex max-h-[min(90dvh,780px)] flex-col lg:max-h-[calc(100dvh-7rem)]">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border p-3">
          <h2 id={titleId} className="min-w-0 break-words text-base font-semibold">{title}</h2>
          <div className="flex items-center gap-1">
            <button type="button" className="btn-secondary !p-2" aria-label={collapsed ? "Mở chi tiết" : "Thu gọn chi tiết"} aria-expanded={!collapsed} aria-controls={panelId} onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? <PanelRightOpen className="size-4" aria-hidden="true" /> : <PanelRightClose className="size-4" aria-hidden="true" />}
            </button>
            <button type="button" className="btn-secondary !p-2" aria-label="Đóng hồ sơ vai" onClick={dismiss}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          {!collapsed && (
            <label className="hidden w-full items-center gap-2 text-xs text-muted lg:flex">
              Rộng bảng chi tiết
              <input type="range" value={width} min={INSPECTOR_WIDTH.minimum} max={INSPECTOR_WIDTH.maximum} step={INSPECTOR_WIDTH.step} onChange={(event) => resize(event.currentTarget.valueAsNumber)} className="w-24 accent-accent-2" />
            </label>
          )}
        </header>
        <div hidden={collapsed} className="min-h-0 overflow-y-auto overscroll-contain">
          <div ref={tabs} role="tablist" aria-label="Hồ sơ vai" className="flex flex-wrap gap-1 border-b border-border p-2">
            {TAB_ORDER.map((id, index) => (
              <button key={id} id={`${panelId}-${id}`} data-tab={id} type="button" role="tab" aria-selected={tab === id} aria-controls={panelId} tabIndex={tab === id ? 0 : -1}
                onClick={() => activate(id)} onKeyDown={(event) => moveTab(event, index)} className="rounded-md px-2.5 py-2 text-xs font-medium text-muted hover:bg-surface-2 hover:text-foreground aria-selected:bg-cyan-400/10 aria-selected:text-cyan-200">
                {INSPECTOR_TABS[id]}
              </button>
            ))}
          </div>
          {loadingTab && <p role="status" className="px-3 pt-2 text-xs text-cyan-200">Đang mở chi tiết…</p>}
          <div id={panelId} aria-busy={loadingTab} role="tabpanel" aria-labelledby={`${panelId}-${tab}`} tabIndex={0} className="min-w-0 space-y-3 p-3 text-sm">{children}</div>
        </div>
      </div>
    </dialog>
  );
}


function adjacentTabIndex(key: string, index: number): number | undefined {
  const last = TAB_ORDER.length - 1;
  switch (key) {
    case "Home": return 0;
    case "End": return last;
    case "ArrowRight": return index === last ? 0 : index + 1;
    case "ArrowLeft": return index === 0 ? last : index - 1;
  }
}
