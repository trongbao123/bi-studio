"use client";

import { useEffect, useRef, useState } from "react";
import { BrandIcon, STEP_ICONS } from "@/components/brand-icons";
import { CARD_STATE_TEXT, type CardId, type CardState, type CardView } from "@/lib/flow/model";
import { buildPipeline, segmentTone, splitMetric, type SegmentTone } from "@/lib/flow/pipeline";
import { STATE_COLOR } from "./nodes";

type Props = {
  cards: Record<CardId, CardView>;
  selected: CardId;
  onPick: (id: CardId) => void;
};

/** Màu đoạn nối: đã đi qua = jade đặc, đang chảy = cyan lướt nhẹ, chưa tới = xám mờ. */
const SEGMENT: Record<SegmentTone, string> = {
  done: "bg-[#4fd1a5]/70",
  active: "pipe-active",
  pending: "bg-white/10",
};

/** Chấm mốc trên đường: chỉ xong / đang chạy / lỗi mới có màu, còn lại là vòng rỗng. */
const DOT_COLOR: Partial<Record<CardState, string>> = { done: STATE_COLOR.done, run: STATE_COLOR.run, error: STATE_COLOR.error };

/** Icon nét một màu (không dùng bảng màu theo bước của sơ đồ). */
function StepIcon({ id }: { id: CardId }) {
  if (id === "youtube") return <BrandIcon id="youtube" size={18} />;
  const Icon = STEP_ICONS[id];
  return Icon ? <Icon size={18} strokeWidth={1.7} className="text-zinc-300" /> : null;
}

/** Số cột thật của lưới (đọc từ CSS) — cần để bỏ đoạn nối ở cuối mỗi hàng khi lưới xuống dòng. */
function useColumns() {
  const ref = useRef<HTMLOListElement>(null);
  const [cols, setCols] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(" ").length));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, cols };
}

function Metric({ text }: { text: string }) {
  const { label, big, unit } = splitMetric(text);
  if (!big) return <p className="line-clamp-2 text-[15px] font-medium leading-5 text-zinc-200">{label}</p>;
  return (
    <div className="min-w-0">
      {label && <p className="truncate text-xs text-muted">{label}</p>}
      <p className="flex items-baseline gap-1.5 truncate">
        <b className="text-[22px] font-semibold leading-8 tracking-tight tabular-nums text-zinc-50">{big}</b>
        {unit && <span className="truncate text-xs text-muted">{unit}</span>}
      </p>
    </div>
  );
}

function StepCard({ view, selected, onPick }: { view: CardView; selected: boolean; onPick: (id: CardId) => void }) {
  const pct = view.state === "run" && view.progress != null ? Math.round(view.progress * 100) : null;
  const metric = view.metrics[0] ?? view.subtitle;
  const meta = view.metrics[0] ? (view.metrics[1] ?? view.ai?.label ?? "") : (view.ai?.label ?? "");
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-state={view.state}
      onClick={() => onPick(view.id)}
      style={{ "--c": STATE_COLOR[view.state] } as React.CSSProperties}
      className="pipe-card flex w-full flex-col gap-2 rounded-2xl p-3.5 text-left md:h-[156px]"
    >
      <span className="flex items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[.06]">
          <StepIcon id={view.id} />
        </span>
        <span className="fpill ml-auto">{pct != null ? `${pct}%` : CARD_STATE_TEXT[view.state]}</span>
      </span>
      <b className="truncate text-[15px] font-semibold leading-5 text-zinc-50" title={view.title}>
        {view.title}
      </b>
      <span className="flex min-h-0 flex-1 items-end gap-2">
        <span className="min-w-0 flex-1">
          <Metric text={metric} />
          {meta && (
            <span className="mt-0.5 block truncate text-xs text-muted" title={meta}>
              {meta}
            </span>
          )}
        </span>
        {view.thumb && (
          // eslint-disable-next-line @next/next/no-img-element -- file từ GitHub Release qua redirect, không tối ưu được bằng next/image
          <img src={view.thumb} alt="" width={56} height={32} loading="lazy" decoding="async" onError={(e) => (e.currentTarget.style.display = "none")} className="hidden h-8 w-14 shrink-0 rounded-md object-cover md:block" />
        )}
      </span>
    </button>
  );
}

/**
 * Màn mặc định của flow: một hàng bước theo thứ tự pipeline, nối bằng MỘT đường mảnh (xong = jade, đang chạy = cyan lướt nhẹ, chưa tới = xám).
 * Bước bỏ qua không có thẻ — gom thành một dòng mờ phía dưới. Màn hẹp xếp thành danh sách dọc.
 */
export function PipelineView({ cards, selected, onPick }: Props) {
  const { steps, skipped } = buildPipeline(cards);
  const { ref, cols } = useColumns();
  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 py-6 sm:px-8 sm:py-8">
      <ol ref={ref} className="grid grid-cols-1 gap-x-4 gap-y-4 md:gap-y-7 md:[grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]">
        {steps.map((view, i) => {
          const last = i === steps.length - 1;
          const endOfRow = (i + 1) % cols === 0;
          const tone = segmentTone(steps, i);
          const dot = DOT_COLOR[view.state];
          return (
            <li key={view.id} className="relative">
              <div className="mb-2.5 hidden h-2.5 items-center md:flex" aria-hidden>
                <span className="block h-2.5 w-2.5 rounded-full" style={dot ? { background: dot } : { boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.28)" }} />
              </div>
              {!last && !endOfRow && <span aria-hidden className={`absolute -right-4 top-[4.5px] left-3.5 hidden h-px md:block ${SEGMENT[tone]}`} />}
              {!last && <span aria-hidden className={`absolute -bottom-4 left-[30px] block h-4 w-px md:hidden ${SEGMENT[tone]}`} />}
              <StepCard view={view} selected={view.id === selected} onPick={onPick} />
            </li>
          );
        })}
      </ol>
      {skipped.length > 0 && (
        <p className="mt-8 text-[13px] text-zinc-500">
          Bỏ qua:{" "}
          {skipped.map((v, i) => (
            <span key={v.id}>
              {i > 0 && " · "}
              <button type="button" onClick={() => onPick(v.id)} className="underline-offset-2 hover:text-zinc-300 hover:underline" title={v.subtitle}>
                {v.title.replace(/\s*\(.*\)/, "")}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
