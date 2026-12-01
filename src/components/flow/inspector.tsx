"use client";

import { useState } from "react";
import { CARD_STATE_TEXT, type CardId, type CardView, type FlowData } from "@/lib/flow/model";
import { NodeIcon, STATE_COLOR } from "./nodes";
import { PANELS, type Tab } from "./panels";

const TABS: [Tab, string][] = [
  ["out", "Kết quả"],
  ["in", "Đầu vào / Prompt"],
  ["log", "Nhật ký"],
];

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
    <aside className="panel-text glass-strong relative flex min-h-0 flex-col overflow-hidden !rounded-none !border-x-0 !border-b-0 lg:!border-l lg:!border-t-0">
      {/* Quầng màu theo trạng thái thẻ đang chọn ở đầu bảng. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 opacity-70" style={{ background: `radial-gradient(70% 100% at 0% 0%, ${STATE_COLOR[view.state]}2b, transparent 72%)` }} />
      <div className="relative px-6 pt-5">
        <div className="flex items-center gap-3.5">
          <div className="fnode-tile grid h-12 w-12 shrink-0 place-items-center rounded-2xl" style={{ "--c": STATE_COLOR[view.state] } as React.CSSProperties}>
            <NodeIcon id={selected} brand={selected === "trends" ? null : view.ai?.brand} size={24} />
          </div>
          <div className="min-w-0 flex-1 pr-10">
            <h3 className="truncate text-xl font-extrabold tracking-tight">{view.title}</h3>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <span className="fpill" style={{ "--c": STATE_COLOR[view.state] } as React.CSSProperties}>
                {CARD_STATE_TEXT[view.state]}
              </span>
              <span className="min-w-0 truncate">{view.subtitle}</span>
              {view.warning && <span className="text-amber-400">· {view.warning}</span>}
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
      <div className="relative min-h-0 flex-1 overflow-x-hidden px-6 py-5 lg:overflow-y-auto">
        {/* key đổi theo thẻ + tab → nội dung mờ vào nhẹ mỗi lần chuyển. */}
        <div key={`${selected}:${tab}`} className="panel-swap">
          <Panel data={data} tab={tab} />
        </div>
      </div>
    </aside>
  );
}
