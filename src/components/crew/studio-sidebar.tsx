"use client";

import { createPortal } from "react-dom";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";

const SIDEBAR_KEY = "studio.sidebar.collapsed";

export function StudioSidebar({ children, pause }: { children: ReactNode; pause: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [hint, setHint] = useState<{ text: string; left: number; top: number } | null>(null);
  function showControlName(target: EventTarget | null) {
    const control = target instanceof Element ? target.closest("a,button,summary") : null;
    const text = control?.getAttribute("aria-label") || control?.textContent?.trim();
    if (!collapsed || !control || !text || !window.matchMedia("(min-width: 1024px)").matches) {
      setHint(null);
      return;
    }
    const bounds = control.getBoundingClientRect();
    setHint({ text, left: bounds.right + 9, top: Math.max(18, Math.min(window.innerHeight - 18, bounds.top + bounds.height / 2)) });
  }
  useEffect(() => {
    const restore = requestAnimationFrame(() => {
      try { setCollapsed(localStorage.getItem(SIDEBAR_KEY) === "1"); } catch { /* Storage is optional. */ }
    });
    return () => cancelAnimationFrame(restore);
  }, []);
  useEffect(() => {
    if (!collapsed) return;
    const clearHint = () => setHint(null);
    window.addEventListener("resize", clearHint);
    return () => window.removeEventListener("resize", clearHint);
  }, [collapsed]);
  function toggleSidebar() {
    setCollapsed(!collapsed);
    try { localStorage.setItem(SIDEBAR_KEY, collapsed ? "0" : "1"); } catch { /* Keep the current session usable. */ }
  }
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  return <aside className="studio-shell-sidebar" data-collapsed={collapsed}
    onPointerOver={event => showControlName(event.target)} onPointerLeave={() => setHint(null)}
    onFocus={event => showControlName(event.target)} onBlur={() => setHint(null)}
    onScroll={() => setHint(null)} onClickCapture={() => setHint(null)}
    onKeyDown={event => { if (event.key === "Escape") setHint(null); }}>
    {collapsed && hint && createPortal(<div aria-hidden="true" className="studio-control-hint"
      style={{ left: hint.left, top: hint.top }}>{hint.text}</div>, document.body)}
    <div className="studio-sidebar-brand">
      <Link href="/" className="studio-sidebar-home" aria-label="BI-STUDIO · Về Xưởng" title="Về Xưởng">
        <BrandMark size={28} /><span>BI-STUDIO</span>
      </Link>
      <button type="button" className="studio-sidebar-toggle" onClick={toggleSidebar}
        aria-label={collapsed ? "Mở rộng menu Studio" : "Thu gọn menu Studio"} aria-expanded={!collapsed}>
        <Toggle size={16} />
      </button>
    </div>
    {children}
    <div className="studio-sidebar-controls">{pause}</div>
  </aside>;
}
