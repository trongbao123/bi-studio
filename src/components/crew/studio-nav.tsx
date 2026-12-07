"use client";

import { ChevronDown, Menu } from "lucide-react";
import { WORKSPACE_GROUPS, WORKSPACE_PRIMARY, sectionOf, studioHref, type StudioDestination, type StudioGroup } from "@/lib/studio/navigation";
import Link, { useLinkStatus } from "next/link";
import { useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type CurrentStudioRoute = { pathname: string };

/** Group the actual Studio destinations and select a link by route and view. */
export function StudioNavigation({ pending = false }: { pending?: boolean }) {
  return pending ? <StudioLinks pathname="" /> : <CurrentStudioLinks />;
}

function CurrentStudioLinks() {
  const pathname = usePathname();
  return <StudioLinks pathname={pathname} />;
}

function StudioLinks(route: CurrentStudioRoute) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  function closeMenu() { setOpen(false); }
  return <div className="workspace-destinations" onKeyDown={event => {
    if (event.key === "Escape" && open) { closeMenu(); trigger.current?.focus(); }
  }}>
    <button ref={trigger} type="button" className="workspace-menu-trigger" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>
      <Menu size={18} />Menu
    </button>
    <nav aria-label="Điều hướng chính" id={menuId} className="workspace-menu" data-open={open}>
      <div className="workspace-primary">
        {WORKSPACE_PRIMARY.map(destination => <StudioLink key={destination.path} destination={destination} route={route} onNavigate={closeMenu} />)}
      </div>
      {WORKSPACE_GROUPS.map(group => <StudioGroupMenu key={group.label + route.pathname}
        group={group} route={route} onNavigate={closeMenu} />)}
    </nav>
  </div>;
}

function StudioGroupMenu({ group, route, onNavigate }: { group: StudioGroup; route: CurrentStudioRoute; onNavigate: () => void }) {
  const { icon: GroupIcon, label, links } = group;
  return (
    <details open={links.some(destination => studioDestinationActive(destination, route))} className="group/menu">
      <summary aria-label={label} title={label} className="flex min-h-8 cursor-pointer list-none items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-semibold text-zinc-200 hover:bg-white/5 lg:[[data-collapsed=true]_&]:justify-center lg:[[data-collapsed=true]_&]:px-0">
        <GroupIcon className="size-4 shrink-0 text-indigo-300" aria-hidden="true" />
        <span className="flex-1 lg:[[data-collapsed=true]_&]:hidden">{label}</span>
        <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-muted group-open/menu:rotate-0 lg:[[data-collapsed=true]_&]:hidden" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-0.5">
        {links.map((destination) => <StudioLink key={studioHref(destination)} destination={destination} route={route} onNavigate={onNavigate} />)}
      </div>
    </details>
  );
}

function studioDestinationActive(destination: StudioDestination, route: CurrentStudioRoute): boolean {
  const { path } = destination;
  if (!route.pathname) return false;
  if (path === "/series") return ["/series", "/lich-su", "/chapters"].some(prefix => route.pathname === prefix || route.pathname.startsWith(`${prefix}/`));
  if (path === "/" || path === "/videos" || path === "/settings/ai") return path === "/" ? route.pathname === "/" : route.pathname.startsWith(path);
  return sectionOf(route.pathname)?.path === path;
}

function StudioLink({ destination, route, onNavigate, active = studioDestinationActive(destination, route) }: { active?: boolean; destination: StudioDestination; route: CurrentStudioRoute; onNavigate: () => void }) {
  const { label, icon: Icon } = destination;
  return (
    <Link href={studioHref(destination)} onNavigate={onNavigate} aria-label={label} title={label} aria-current={active ? "page" : undefined}
      className={`flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 py-1.5 pl-7 text-[13px] font-medium transition-colors lg:min-h-8
        ${active ? "border-indigo-300/20 bg-indigo-400/15 text-white" : "border-transparent text-zinc-300 hover:border-white/10 hover:bg-white/5 hover:text-foreground"}`}>
      <Icon aria-hidden="true" className="hidden size-4 shrink-0 text-indigo-300 lg:[[data-collapsed=true]_&]:block" />
      <span>{label}</span><LinkPending />
    </Link>
  );
}

function LinkPending() {
  const { pending } = useLinkStatus();
  return pending && <span role="status" aria-label="Đang mở" className="ml-auto size-3 shrink-0 rounded-full border border-current border-r-transparent text-cyan-300 motion-safe:animate-spin" />;
}
