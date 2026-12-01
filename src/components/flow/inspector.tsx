"use client";

import { useState } from "react";
import { CARD_STATE_TEXT, type CardId, type CardView, type FlowData } from "@/lib/flow/model";
import { NodeIcon } from "./nodes";
import { PANELS, type Tab } from "./panels";

const TABS: [Tab, string][] = [
  ["out", "Kết quả"],
  ["in", "Đầu vào / Prompt"],
  ["log", "Nhật ký"],
];

const STATE_CHIP: Record<CardView["state"], string> = {
  done: "bg-emerald-400/15 text-emerald-200",
  run: "bg-accent-2/15 text-cyan-200",
  error: "bg-rose-500/20 text-rose-200",
  quota: "bg-amber-400/15 text-amber-200",
  wait: "bg-white/10 text-zinc-300",
  idle: "bg-white/10 text-zinc-400",
  skip: "bg-white/5 text-zinc-500",
};

type Props = {
  data: FlowData;
  cards: Record<CardId, CardView>;
  selected: CardId;
};

/** Bảng chi tiết của thẻ đang chọn: bên phải canvas (≥1024px) hoặc ngay dưới canvas trên màn hẹp. */
export function Inspector({ data, cards, selected }: Props) {
  const [tab, setTab] = useState<Tab>("out");
  const [shown, setShown] = useState(selected);
  // Đổi node thì về tab đầu.
  if (shown !== selected) {
    setShown(selected);
    setTab("out");
  }
  const view = cards[selected];
  const Panel = PANELS[selected];

  return (
    <aside className="panel-text glass-strong flex min-h-0 flex-col !rounded-none !border-x-0 !border-b-0 lg:!border-l lg:!border-t-0">
      <div className="px-6 pt-5">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-border bg-white/[.05] text-lg">
            <NodeIcon id={selected} brand={selected === "trends" ? null : view.ai?.brand} size={24} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-xl font-extrabold tracking-tight">{view.title}</h3>
            <p className="text-sm text-muted">
              <span className={`mr-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${STATE_CHIP[view.state]}`}>{CARD_STATE_TEXT[view.state]}</span>
              {view.subtitle}
              {view.warning && <span className="text-amber-400"> · {view.warning}</span>}
            </p>
          </div>
        </div>
        <div role="tablist" className="seg mt-4 w-full">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className="seg-item flex-1"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden px-6 py-6 lg:overflow-y-auto">
        {/* key đổi theo thẻ + tab → nội dung mờ vào nhẹ mỗi lần chuyển. */}
        <div key={`${selected}:${tab}`} className="panel-swap">
          <Panel data={data} tab={tab} />
        </div>
      </div>
    </aside>
  );
}
