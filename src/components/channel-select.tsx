"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState, useTransition } from "react";
import { setViewChannelAction } from "@/app/actions";

type Option = { key: string; name: string };

/** Danh sách kênh để lọc web: "Tất cả" + từng kênh. Đổi xong server tự vẽ lại trang theo kênh mới. */
export function ChannelSelect({ options, current }: { options: Option[]; current: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const all = [{ key: "all", name: "Tất cả kênh" }, ...options];
  const label = all.find((o) => o.key === current)?.name ?? "Tất cả kênh";
  const pick = (key: string) => {
    setOpen(false);
    if (key !== current) start(() => setViewChannelAction(key));
  };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-10 w-full min-w-40 items-center justify-between gap-2 rounded-xl bg-white/[.05] px-3 text-left text-sm transition-colors hover:bg-white/[.09]"
      >
        <span className="min-w-0">
          <span className={`block max-w-40 truncate font-medium ${pending ? "opacity-60" : ""}`}><span className="mr-1.5 text-xs font-normal text-muted">Kênh</span>{label}</span>
        </span>
        <ChevronsUpDown size={15} className="shrink-0 text-muted" />
      </button>
      {open && (
        <ul role="listbox" className="pop-in absolute right-0 top-full z-30 mt-2 min-w-56 overflow-hidden rounded-xl border border-white/10 bg-surface-3 p-1 shadow-[0_18px_50px_rgba(0,0,0,.55)] max-md:static max-md:mt-1 max-md:min-w-0">
          {all.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                role="option"
                aria-selected={o.key === current}
                onClick={() => pick(o.key)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-white/[.05]"
              >
                <span className="truncate">{o.name}</span>
                {o.key === current && <Check size={14} className="shrink-0 text-accent-2" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
