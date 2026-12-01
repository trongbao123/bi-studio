"use client";

import { useState } from "react";
import { CARD_STATE_TEXT, type CardId, type CardView, type FlowData } from "@/lib/flow/model";
import type { SubView } from "@/lib/flow/subnodes";
import { ChipIcon, NodeIcon, STATE_COLOR } from "./nodes";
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
  /** Node con (model, giọng, memory…) của mọi thẻ — chỉ phần của thẻ đang chọn được hiện ở mục Cài đặt. */
  subs: SubView[];
};

/** Bảng chi tiết của thẻ đang chọn: bên phải canvas (≥1024px) hoặc ngay dưới canvas trên màn hẹp. */
export function Inspector({ data, cards, selected, subs }: Props) {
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
      <div className="relative px-6 pt-5">
        <div className="flex items-center gap-3.5">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/[.06]">
            <NodeIcon id={selected} brand={selected === "trends" ? null : view.ai?.brand} size={24} />
          </div>
          <div className="min-w-0 flex-1 pr-10">
            <h3 className="truncate text-xl font-semibold tracking-tight">{view.title}</h3>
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
          {tab === "out" && <Settings subs={subs.filter((x) => x.parent === selected)} />}
        </div>
      </div>
    </aside>
  );
}

/** Cài đặt của thẻ: model / giọng / memory… (trước đây là các chip quanh thẻ trên sơ đồ). Chưa có dữ liệu → mờ. */
function Settings({ subs }: { subs: SubView[] }) {
  if (!subs.length) return null;
  return (
    <section className="mt-8">
      <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Cài đặt</h4>
      <ul className="divide-y divide-white/[.06]">
        {subs.map((x) => (
          <li key={x.id} className={`flex items-center gap-3 py-2.5 text-sm ${x.ok ? "" : "opacity-50"}`}>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-white/[.05]">
              <ChipIcon view={x} size={15} />
            </span>
            <span className="text-muted">{x.label}</span>
            <span className="ml-auto min-w-0 truncate text-right font-medium text-zinc-100" title={x.value}>
              {x.value}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
