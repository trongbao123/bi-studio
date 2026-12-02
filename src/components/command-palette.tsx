"use client";

import { ArrowRight, Clapperboard, CornerDownLeft, Hash, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { STUDIO_GROUPS, studioHref } from "@/lib/studio/navigation";
import { NAV } from "@/lib/nav";

type Item = { id: string; label: string; hint?: string; icon: ReactNode; href: string; group: string };

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

const SHORTCUTS: Item[] = [
  { id: "new", label: "Tạo truyện mới", hint: "Viết ý tưởng, AI dựng story bible", icon: <Plus size={17} />, href: "/series/new", group: "Việc nhanh" },
  { id: "running", label: "Video đang làm", icon: <Clapperboard size={17} />, href: "/videos?loc=running", group: "Việc nhanh" },
  { id: "ready", label: "Video chờ đăng", icon: <Clapperboard size={17} />, href: "/videos?loc=ready", group: "Việc nhanh" },
  { id: "failed", label: "Video bị lỗi", icon: <Clapperboard size={17} />, href: "/videos?loc=failed", group: "Việc nhanh" },
];

const studioPages = STUDIO_GROUPS.flatMap(group => group.links.map(destination => {
  const href = studioHref(destination);
  return { id: href, href, label: destination.label, icon: <destination.icon size={17} />, group: group.label };
}));
const globalPages = NAV.map(destination => ({
  id: destination.href, href: destination.href, label: destination.label, icon: <destination.icon size={17} />, group: "Đi tới",
}));
const PALETTE_DESTINATIONS: Item[] = [...globalPages, ...SHORTCUTS, ...studioPages];

function matchingDestinations(needle: string): Item[] {
  const matches = new Map<string, Item>();
  for (const item of PALETTE_DESTINATIONS) {
    if (fold(item.label).includes(needle) && !matches.has(item.href)) matches.set(item.href, item);
  }
  return [...matches.values()];
}

/**
 * Bảng lệnh ⌘K: nhảy trang, lối tắt, mở video theo số (#10094) hoặc tìm video theo tên chương/truyện.
 * Không gọi API riêng: tìm theo tên chuyển sang /videos?q= (ô tìm có sẵn của danh sách).
 */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const items = useMemo<Item[]>(() => {
    const query = q.trim();
    const needle = fold(query);
    const hits = matchingDestinations(needle);
    const dynamic: Item[] = [];
    const id = query.replace(/^#/, "");
    if (/^\d{1,9}$/.test(id)) dynamic.push({ id: "open-id", label: `Mở video #${id}`, hint: "Màn flow của video", icon: <Hash size={17} />, href: `/videos/${id}`, group: "Video" });
    if (query) dynamic.push({ id: "find", label: `Tìm video “${query}”`, hint: "Theo tên chương, tên truyện, số chương", icon: <Search size={17} />, href: `/videos?q=${encodeURIComponent(query.slice(0, 80))}`, group: "Video" });
    return /^#?\d+$/.test(query) ? [...dynamic, ...hits] : [...hits, ...dynamic];
  }, [q]);

  useEffect(() => {
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    router.push(item.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(items[cursor]);
    }
  };

  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[60] grid items-start justify-items-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Tìm nhanh và lệnh" onKeyDown={onKeyDown}>
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-sm" tabIndex={-1} />
      <div className="pop-in glass-strong relative w-full max-w-xl overflow-hidden rounded-2xl">
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search size={18} className="text-accent-2" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            role="combobox"
            aria-expanded
            aria-controls="cmd-list"
            placeholder="Gõ tên trang, số video (#10094) hoặc tên chương…"
            className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-muted focus-visible:!outline-none"
          />
          <kbd className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted">Esc</kbd>
        </div>
        <ul id="cmd-list" ref={listRef} role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">Không có gì khớp. Thử gõ số video hoặc tên chương.</li>}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            const on = i === cursor;
            return (
              <li key={item.id} role="presentation">
                {header && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted first:pt-1">{header}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  onMouseMove={() => setCursor(i)}
                  onClick={() => go(item)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${on ? "bg-accent/20 text-white" : "text-foreground/90"}`}
                >
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on ? "bg-accent/30 text-accent-2" : "bg-white/[.05] text-muted"}`}>{item.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.label}</span>
                    {item.hint && <span className="block truncate text-xs text-muted">{item.hint}</span>}
                  </span>
                  {on ? <CornerDownLeft size={15} className="text-muted" /> : <ArrowRight size={14} className="text-muted/40" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
