"use client";

import { useId, useState } from "react";
import { scanTrendsAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { isLifeNarrator } from "@/lib/flow/tts-used";
import { videoEditorHref } from "@/lib/studio/editor-href";
import { nodeOperation } from "@/lib/flow/node-replay";
import { connectionsOf } from "@/lib/flow/edges";
import { PROGRESS_OF, CARD_STATE_TEXT, type CardId, type CardView, type FlowData } from "@/lib/flow/model";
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
  onSelect: (id: CardId) => void;
};

/** Bảng chi tiết của thẻ đang chọn: bên phải canvas (≥1024px) hoặc ngay dưới canvas trên màn hẹp. */
export function Inspector({ data, cards, selected, subs, onSelect }: Props) {
  const [tab, setTab] = useState<Tab>("out");
  const [shown, setShown] = useState(selected);
  // Đổi node thì về tab đầu.
  if (shown !== selected) {
    setShown(selected);
    setTab("out");
  }
  const view = cards[selected];
  const Panel = PANELS[selected];
  const connections = connectionsOf(selected);
  const stepId = PROGRESS_OF[selected];
  const execution = stepId ? data.video.progress?.steps[stepId] : undefined;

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
          {tab === "log" && execution && (
            <dl className="mb-4 grid gap-1 border-b border-border pb-3 text-sm">
              {execution.model && <div><dt className="inline text-muted">Model thực thi · </dt><dd className="inline">{execution.model}</dd></div>}
              {execution.startedAt && <div><dt className="inline text-muted">Bắt đầu · </dt><dd className="inline">{new Date(execution.startedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</dd></div>}
              {execution.finishedAt && <div><dt className="inline text-muted">Kết thúc · </dt><dd className="inline">{new Date(execution.finishedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</dd></div>}
              {execution.error && <div className="text-danger">{execution.error}</div>}
            </dl>
          )}
          {tab !== "log" && (
            <nav aria-label="Các bước liên quan" className="mb-4 flex flex-wrap items-center gap-2 border-b border-border pb-3 text-sm">
              <span className="text-muted">{tab === "in" ? "Nhận đầu vào từ" : "Chuyển kết quả đến"}</span>
              {(tab === "in" ? connections.inputs : connections.outputs).map((id) => (
                <button key={id} type="button" className="rounded-md border border-border px-2 py-1 hover:text-gold" onClick={() => onSelect(id)}>{cards[id].title}</button>
              ))}
              {(tab === "in" ? connections.inputs : connections.outputs).length === 0 && <span>{tab === "in" ? "Đầu dây chuyền" : "Cuối dây chuyền"}</span>}
            </nav>
          )}
          {tab === "out" && <NodeAction cardId={selected} />}
          {selected === "video" && <nav aria-label="Không gian dựng phim" className="mb-4 flex gap-4 text-sm text-sky-300">
            <a href={videoEditorHref({ videoId: data.video.id, life: isLifeNarrator(data.series.narratorKind) })}>Mở timeline ↗</a>
            <a href={`/studio/pipeline/${data.video.id}`}>Ma trận phân cảnh ↗</a>
          </nav>}
          <Panel data={data} tab={tab} />
          {tab === "out" && <Settings subs={subs.filter((x) => x.parent === selected)} />}
        </div>
      </div>
    </aside>
  );
}

function NodeAction({ cardId }: { cardId: CardId }) {
  const reasonId = useId();
  const operation = nodeOperation(cardId);
  if (operation.kind === "existing") return <p className="mb-4 text-xs text-muted">{operation.description}</p>;
  if (operation.kind === "scan-trends") {
    return (
      <section className="mb-4 space-y-2 rounded-xl border border-border px-3 py-2.5">
        <ActionForm action={scanTrendsAction} submitLabel="Quét lại xu hướng dùng chung" variant="secondary" />
        <p className="text-xs text-muted">Cập nhật dữ liệu Xu hướng dùng cho các video sau.</p>
      </section>
    );
  }
  return (
    <section className="mb-4 space-y-2 rounded-xl border border-border px-3 py-2.5">
      <button type="button" disabled aria-describedby={reasonId} className="btn-secondary opacity-55">Chạy lại bước này</button>
      <p id={reasonId} className="text-xs text-muted">{operation.reason}</p>
    </section>
  );
}

/** Cài đặt của thẻ: model / giọng / memory… (trước đây là các chip quanh thẻ trên sơ đồ). Chưa có dữ liệu → mờ. */
function Settings({ subs }: { subs: SubView[] }) {
  if (!subs.length) return null;
  return (
    <section className="mt-8">
      <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">Chi tiết công đoạn</h4>
      <ul className="divide-y divide-white/[.06]">
        {subs.map((x) => (
          <li key={x.id} className={`flex items-center gap-3 py-2.5 text-sm ${x.ok ? "" : "opacity-50"}`}>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-white/[.05]">
              <ChipIcon view={x} size={15} />
            </span>
            <span className="text-muted">{x.label}</span>
            <span className="ml-auto min-w-0 truncate text-right font-medium text-zinc-100" title={x.detail || x.value}>
              {x.value}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
