"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";

const SIDEBAR_KEY = "studio.sidebar.collapsed";

export function StudioSidebar({ children, pause }: { children: ReactNode; pause: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const restore = requestAnimationFrame(() => {
      try { setCollapsed(localStorage.getItem(SIDEBAR_KEY) === "1"); } catch { /* Storage is optional. */ }
    });
    return () => cancelAnimationFrame(restore);
  }, []);
  function toggleSidebar() {
    setCollapsed(!collapsed);
    try { localStorage.setItem(SIDEBAR_KEY, collapsed ? "0" : "1"); } catch { /* Keep the current session usable. */ }
  }
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  return <aside className="studio-shell-sidebar" data-collapsed={collapsed}>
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
