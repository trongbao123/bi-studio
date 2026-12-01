"use client";

import { useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { SmartLink } from "./smart-link";
import { YtStats } from "@/components/yt-stats";
import { BrandIcon, STEP_ICONS, type BrandId } from "@/components/brand-icons";
import { CARD_STATE_TEXT, type CardState, type CardView } from "@/lib/flow/model";
import { CARD_WIDTH } from "@/lib/flow/layout";
import { SUB_HEIGHT, SUB_HEIGHT_H, SUB_WIDTH, SUB_WIDTH_H, type SubView } from "@/lib/flow/subnodes";

/** Màu nét icon từng bước — dễ phân biệt khi nhìn lướt canvas. */
const TINT: Record<string, string> = {
  trends: "text-emerald-300",
  thumbnail: "text-rose-300",
  long: "text-amber-300",
  short: "text-fuchsia-300",
  chapter: "text-amber-200",
  seo: "text-violet-300",
  tts: "text-sky-300",
  images: "text-pink-300",
  video: "text-amber-300",
};

/** Icon thẻ: logo hãng thật (YouTube, Claude, OpenAI, Gemini, Cloudflare) khi biết, không thì icon nét. */
export function NodeIcon({ id, brand, size = 30 }: { id: string; brand?: BrandId | null; size?: number }) {
  if (brand) return <BrandIcon id={brand} size={size} />;
  if (id === "youtube") return <BrandIcon id="youtube" size={size} />;
  const Icon = STEP_ICONS[id];
  return Icon ? <Icon size={size} strokeWidth={1.6} className={TINT[id]} /> : null;
}

/** Viền + quầng sáng theo trạng thái (kính tối, sáng viền khi chạy / lỗi). */
const BORDER: Record<CardState, string> = {
  done: "border-emerald-400/35 shadow-[0_0_28px_rgba(52,211,153,.10)]",
  run: "node-glow border-accent-2/70",
  error: "border-rose-400/70 shadow-[0_0_34px_rgba(251,113,133,.22)]",
  quota: "border-amber-400/60 shadow-[0_0_30px_rgba(251,191,36,.16)]",
  wait: "border-white/10 opacity-75",
  idle: "border-white/15 border-dashed opacity-80",
  skip: "border-white/10 opacity-45",
};

const PILL: Record<CardState, string> = {
  done: "bg-emerald-400/15 text-emerald-200",
  run: "bg-accent-2/15 text-cyan-200",
  error: "bg-rose-500/20 text-rose-200",
  quota: "bg-amber-400/15 text-amber-200",
  wait: "bg-white/10 text-zinc-300",
  idle: "bg-white/10 text-zinc-400",
  skip: "bg-white/5 text-zinc-500",
};

const RING_COLOR: Record<CardState, string> = {
  done: "#34d399",
  run: "#22d3ee",
  error: "#fb7185",
  quota: "#fbbf24",
  wait: "rgba(255,255,255,.18)",
  idle: "rgba(255,255,255,.18)",
  skip: "rgba(255,255,255,.12)",
};

const DOT: Record<CardState, string> = { done: "✓", run: "●", error: "!", quota: "⏳", wait: "○", idle: "○", skip: "–" };

const RING_R = 20;
const RING_C = 2 * Math.PI * RING_R;

/** Vòng tiến độ quanh icon: xong = vòng đầy; đang chạy = theo % thật (không có % thì cung cố định); lỗi/quota = vòng đầy màu cảnh báo. */
function ProgressRing({ state, progress, children }: { state: CardState; progress?: number; children: React.ReactNode }) {
  const frac = state === "done" || state === "error" || state === "quota" ? 1 : state === "run" ? (progress ?? 0.28) : 0;
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={RING_R} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="3" />
        {frac > 0 && (
          <circle
            cx="24"
            cy="24"
            r={RING_R}
            fill="none"
            stroke={RING_COLOR[state]}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${RING_C * frac} ${RING_C}`}
            style={{ transition: "stroke-dasharray .7s ease, stroke .4s ease", filter: state === "wait" ? undefined : `drop-shadow(0 0 4px ${RING_COLOR[state]})` }}
          />
        )}
      </svg>
      <span className="relative grid h-8 w-8 place-items-center rounded-full bg-black/30">{children}</span>
    </span>
  );
}

// Cổng nối ẩn (dây chạy liền vào mép thẻ) — chỉ là điểm neo, không cần chấm tròn lộ ra.
const handle = "!h-2 !w-2 !min-h-0 !min-w-0 !border-0 !bg-transparent";
const ring = (on?: boolean) => (on ? "outline outline-2 outline-offset-4 outline-violet-400/90" : "");

/** `row`: hàng của thẻ trong cây, dùng để hiện lần lượt từ trên xuống. */
export type CardNodeData = { view: CardView; selected?: boolean; row?: number; horizontal?: boolean };

/** Mỗi hàng trễ thêm 50ms khi vào trang lần đầu. */
const STAGGER_MS = 50;
/** Node con ra sau thẻ cha một nhịp. */
const SUB_DELAY_MS = 200;

/** Một thẻ trên hàng chính: icon, tên bước, AI thật đã làm, trạng thái và 1–2 chỉ số. */
export function CardNode({ data }: NodeProps<Node<CardNodeData>>) {
  const { view } = data;
  // Thẻ vừa chuyển sang "xong" thì tick nảy một lần (đổi key để chạy lại hoạt ảnh).
  const [prev, setPrev] = useState(view.state);
  const [tickKey, setTickKey] = useState(0);
  if (prev !== view.state) {
    setPrev(view.state);
    if (view.state === "done") setTickKey((k) => k + 1);
  }
  return (
    <div className="node-enter group relative cursor-pointer" style={{ width: CARD_WIDTH, animationDelay: `${(data.row ?? 0) * STAGGER_MS}ms` }}>
      <div
        className={`relative flex flex-col gap-2 rounded-2xl border bg-[rgba(16,18,30,0.82)] p-3 shadow-[0_10px_30px_rgba(0,0,0,.5)] backdrop-blur-md transition-transform group-hover:-translate-y-0.5 ${BORDER[view.state]} ${ring(data.selected)}`}
      >
        <div className="flex items-center gap-2.5">
          <ProgressRing state={view.state} progress={view.progress}>
            <NodeIcon id={view.id} size={18} />
          </ProgressRing>
          <b className="min-w-0 flex-1 truncate text-[15px] font-bold text-zinc-50">{view.title}</b>
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${PILL[view.state]}`}>
            <span key={tickKey} className={view.state === "run" ? "animate-pulse" : tickKey ? "tick-pop" : ""}>
              {DOT[view.state]}
            </span>
            {CARD_STATE_TEXT[view.state]}
          </span>
        </div>

        {view.ai && (
          <p className="flex items-center gap-1.5 text-[13px] text-zinc-300" title={`${view.ai.label}${view.ai.note ? ` (${view.ai.note})` : ""}`}>
            {view.ai.brand && <BrandIcon id={view.ai.brand} size={15} className="shrink-0" />}
            <span className="min-w-0 truncate">{view.ai.label}</span>
            {view.ai.note && <span className="shrink-0 text-xs text-amber-300/80">{view.ai.note}</span>}
          </p>
        )}

        {view.thumb && (
          // eslint-disable-next-line @next/next/no-img-element -- file từ GitHub Release qua redirect, không tối ưu được bằng next/image
          <img src={view.thumb} alt="" width={216} height={72} loading="lazy" decoding="async" className="h-[72px] w-full rounded-lg object-cover ring-1 ring-white/10" />
        )}

        {view.id !== "thumbnail" && view.metrics.length > 0 && (
          <div className="space-y-0.5">
            {view.metrics.map((m, i) => (
              <p key={m} className={`truncate ${i === 0 ? "text-sm font-semibold text-zinc-100" : "text-[13px] text-zinc-400"}`} title={m}>
                {m}
              </p>
            ))}
          </div>
        )}

        {view.yt && (
          <div className="text-zinc-400">
            <YtStats longId={view.yt.longId} shortId={view.yt.shortId} large />
          </div>
        )}

        {view.id === "youtube" && view.chips.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {view.chips.map((c) => (
              <span key={c} className="max-w-full truncate rounded-full border border-white/10 bg-white/[.04] px-2 py-0.5 text-xs text-zinc-300">
                {c}
              </span>
            ))}
          </div>
        )}

        {view.links.length > 0 && (
          <div className="nodrag flex flex-wrap gap-x-3 text-[13px]">
            {view.links.map((l) => (
              <SmartLink key={l.label} href={l.href} onClick={(e) => e.stopPropagation()} className="text-sky-400 underline">
                {l.label}
              </SmartLink>
            ))}
          </div>
        )}

        {view.progress != null && (
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-accent-2 to-accent transition-[width] duration-700 ease-out" style={{ width: `${Math.round(view.progress * 100)}%` }} />
          </div>
        )}

        {view.warning && (
          <span title={view.warning} className="absolute -left-2 -top-2 grid h-6 w-6 place-items-center rounded-full border-2 border-[#0a0b12] bg-amber-400 text-xs font-bold text-black">
            !
          </span>
        )}
        {/* Dọc: vào trên, ra dưới, node con bên phải. Ngang: vào trái, ra phải, node con bên dưới. */}
        {view.id !== "trends" && <Handle type="target" position={data.horizontal ? Position.Left : Position.Top} className={handle} isConnectable={false} />}
        <Handle id="tools" type="source" position={data.horizontal ? Position.Bottom : Position.Right} className={handle} isConnectable={false} />
        {view.id !== "youtube" && <Handle id="out" type="source" position={data.horizontal ? Position.Right : Position.Bottom} className={handle} isConnectable={false} />}
      </div>
    </div>
  );
}

export type SubNodeData = { view: SubView; row?: number; horizontal?: boolean };

/** Node con kiểu n8n: vòng tròn logo/icon + nhãn + model hoặc giá trị thật, nằm bên phải thẻ cha; mờ khi chưa có dữ liệu. */
export function SubNode({ data }: NodeProps<Node<SubNodeData>>) {
  const { view } = data;
  const Icon = STEP_ICONS[view.icon];
  const ring = `relative grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 bg-white/[.06] ${view.ok ? "border-emerald-400/60" : "border-white/20"}`;
  const icon = view.brand ? <BrandIcon id={view.brand} size={20} /> : Icon && <Icon size={18} strokeWidth={1.7} className="text-zinc-300" />;
  if (data.horizontal)
    // Chế độ ngang: vòng tròn + nhãn bên dưới, xếp hàng ngang dưới thẻ cha.
    return (
      <div
        className={`sub-enter flex flex-col items-center gap-1 text-center ${view.ok ? "" : "opacity-50"}`}
        style={{ width: SUB_WIDTH_H, height: SUB_HEIGHT_H, animationDelay: `${(data.row ?? 0) * STAGGER_MS + SUB_DELAY_MS}ms` }}
        title={`${view.label}: ${view.value}`}
      >
        {/* Cổng nằm trong vòng tròn → dây luôn cắm đúng tâm mép trên vòng, không phụ thuộc bề rộng nhãn. */}
        <span className={ring}>
          <Handle type="target" position={Position.Top} className={handle} isConnectable={false} />
          {icon}
        </span>
        <b className="block w-full truncate text-xs font-semibold text-zinc-100">{view.label}</b>
        <span className="-mt-1 block w-full truncate text-[11px] text-zinc-400">{view.value}</span>
      </div>
    );
  return (
    <div
      className={`sub-enter relative flex items-center gap-2.5 rounded-full border bg-[rgba(16,18,30,0.8)] backdrop-blur-sm py-1 pl-1.5 pr-3 ${view.ok ? "border-emerald-400/30" : "border-dashed border-white/20 opacity-50"}`}
      style={{ width: SUB_WIDTH, height: SUB_HEIGHT, animationDelay: `${(data.row ?? 0) * STAGGER_MS + SUB_DELAY_MS}ms` }}
      title={`${view.label}: ${view.value}`}
    >
      <Handle type="target" position={Position.Left} className={handle} isConnectable={false} />
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 bg-white/[.06] ${view.ok ? "border-emerald-400/60" : "border-white/20"}`}>
        {view.brand ? <BrandIcon id={view.brand} size={20} /> : Icon && <Icon size={18} strokeWidth={1.7} className="text-zinc-300" />}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <b className="block truncate text-[13px] font-semibold text-zinc-100">{view.label}</b>
        <span className="block truncate text-xs text-zinc-400">{view.value}</span>
      </span>
    </div>
  );
}

export const nodeTypes = { card: CardNode, sub: SubNode };
