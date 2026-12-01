"use client";

import { memo, useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { SmartLink } from "./smart-link";
import { YtStats } from "@/components/yt-stats";
import { BrandIcon, STEP_ICONS, type BrandId } from "@/components/brand-icons";
import { CARD_STATE_TEXT, type CardState, type CardView } from "@/lib/flow/model";
import { CARD_HEIGHT, CARD_WIDTH } from "@/lib/flow/layout";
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
  i2v: "text-cyan-300",
};

/** Icon thẻ: logo hãng thật (YouTube, Claude, OpenAI, Gemini, Cloudflare) khi biết, không thì icon nét. */
export function NodeIcon({ id, brand, size = 30 }: { id: string; brand?: BrandId | null; size?: number }) {
  if (brand) return <BrandIcon id={brand} size={size} />;
  if (id === "youtube") return <BrandIcon id="youtube" size={size} />;
  const Icon = STEP_ICONS[id];
  return Icon ? <Icon size={size} strokeWidth={1.6} className={TINT[id]} /> : null;
}

/** Màu chủ đạo theo trạng thái — đặt vào biến CSS `--c`, mọi viền / quầng sáng / ô icon trong globals.css lấy từ đó. */
export const STATE_COLOR: Record<CardState, string> = {
  done: "#4fd1a5",
  run: "#22d3ee",
  error: "#f05252",
  quota: "#d4a84b",
  wait: "#8d8ca3",
  idle: "#8d8ca3",
  skip: "#6b6a7d",
};

const DOT: Record<CardState, string> = { done: "✓", run: "●", error: "!", quota: "⏳", wait: "○", idle: "○", skip: "–" };

const RING_R = 20;
const RING_C = 2 * Math.PI * RING_R;

/** Vòng tiến độ quanh ô icon: xong = vòng đầy; đang chạy = theo % thật (không có % thì cung cố định); lỗi/quota = vòng đầy màu cảnh báo. */
function ProgressRing({ state, progress, children }: { state: CardState; progress?: number; children: React.ReactNode }) {
  const frac = state === "done" || state === "error" || state === "quota" ? 1 : state === "run" ? (progress ?? 0.28) : 0;
  return (
    <span className="relative grid h-12 w-12 shrink-0 place-items-center">
      <svg viewBox="0 0 48 48" className={`absolute inset-0 -rotate-90 ${state === "run" && progress == null ? "ring-spin" : ""}`} aria-hidden>
        <circle cx="24" cy="24" r={RING_R} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="2.5" />
        {frac > 0 && (
          <circle
            cx="24"
            cy="24"
            r={RING_R}
            fill="none"
            stroke="var(--c)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={`${RING_C * frac} ${RING_C}`}
            opacity={state === "done" ? 0.55 : 1}
            style={{ transition: "stroke-dasharray .7s ease, stroke .4s ease" }}
          />
        )}
      </svg>
      {state === "run" && (
        <svg viewBox="0 0 48 48" className="ring-sweep absolute inset-0" aria-hidden>
          <circle cx="24" cy="24" r={RING_R} fill="none" stroke="#ecfeff" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${RING_C * 0.12} ${RING_C}`} opacity="0.9" />
        </svg>
      )}
      <span className="fnode-tile relative grid h-9 w-9 place-items-center rounded-[11px]">{children}</span>
    </span>
  );
}

// Cổng nối ẩn (dây chạy liền vào mép thẻ) — chỉ là điểm neo, không cần chấm tròn lộ ra.
const handle = "!h-2 !w-2 !min-h-0 !min-w-0 !border-0 !bg-transparent";

/** `row`: hàng của thẻ trong cây, dùng để hiện lần lượt từ trên xuống. */
export type CardNodeData = { view: CardView; selected?: boolean; row?: number; horizontal?: boolean };

/** Mỗi hàng trễ thêm 50ms khi vào trang lần đầu. */
const STAGGER_MS = 50;
/** Chip ra sau thẻ cha một nhịp. */
const SUB_DELAY_MS = 200;

const METRIC_NUMBER = /^(\D*?)(\d[\d.,]*(?:\/\d+)?)(\s+\D*)?$/;

/** Chỉ số "hero": tách số đầu tiên ra để in lớn ("6.068 từ" → 6.068 + từ); chuỗi không dạng số thì in nguyên. */
function HeroMetric({ text }: { text: string }) {
  // Số đổi giá trị (không tính lần vẽ đầu) thì nảy + sáng một nhịp: đổi key để chạy lại hoạt ảnh.
  const [prev, setPrev] = useState(text);
  const [bump, setBump] = useState(0);
  if (prev !== text) {
    setPrev(text);
    setBump((k) => k + 1);
  }
  const m = METRIC_NUMBER.exec(text);
  if (!m) return <p className="truncate text-[17px] font-semibold leading-7 text-zinc-50" title={text}>{text}</p>;
  const [, pre, num, post] = m;
  return (
    <p className="flex items-baseline gap-1.5 truncate leading-7" title={text}>
      {pre.trim() && <span className="text-xs font-medium uppercase tracking-wide text-zinc-400">{pre.trim()}</span>}
      <b key={bump} className={`${bump ? "num-bump " : ""}text-[26px] font-bold leading-7 tracking-tight text-zinc-50 tabular-nums`}>{num}</b>
      {post?.trim() && <span className="text-[13px] text-zinc-400">{post.trim()}</span>}
    </p>
  );
}

/** Thanh sóng giọng đọc: trang trí (không phải sóng âm thật), chiều cao suy từ chỉ số để ổn định giữa các lần vẽ. */
const WAVE_BARS = Array.from({ length: 32 }, (_, i) => 22 + Math.round(Math.abs(Math.sin(i * 1.7) * 0.6 + Math.sin(i * 0.53 + 1) * 0.4) * 78));

function Waveform({ running }: { running: boolean }) {
  return (
    <div className="flex h-7 items-center gap-[3px]" aria-hidden>
      {WAVE_BARS.map((h, i) => (
        <i key={i} className={`fwave block w-[3px] shrink-0 rounded-full ${running ? "fwave-run" : "fwave-idle"}`} style={{ height: `${h}%`, animationDelay: `${(i % 8) * 90}ms` }} />
      ))}
    </div>
  );
}

/** Ảnh xem trước trong thẻ; tải lỗi (file chưa tới / hết hạn) thì ẩn hẳn thay vì để khung ảnh vỡ. */
function CardThumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- file từ GitHub Release qua redirect, không tối ưu được bằng next/image
    <img src={src} alt="" width={112} height={64} loading="lazy" decoding="async" onError={() => setFailed(true)} className="h-16 w-28 shrink-0 rounded-lg object-cover ring-1 ring-white/15" />
  );
}

/** Một thẻ trên hàng chính: ô icon + vòng tiến độ, tên bước, AI thật đã làm, trạng thái và 1–2 chỉ số lớn. */
function CardNodeImpl({ data }: NodeProps<Node<CardNodeData>>) {
  const { view } = data;
  // Thẻ vừa chuyển sang "xong" thì tick nảy một lần (đổi key để chạy lại hoạt ảnh).
  const [prev, setPrev] = useState(view.state);
  const [tickKey, setTickKey] = useState(0);
  if (prev !== view.state) {
    setPrev(view.state);
    if (view.state === "done") setTickKey((k) => k + 1);
  }
  const [hero, second] = view.metrics;
  const pct = view.progress != null ? Math.round(view.progress * 100) : null;
  const isThumbCard = view.id === "thumbnail";
  return (
    <div className="node-enter group relative cursor-pointer" style={{ width: CARD_WIDTH, height: CARD_HEIGHT, animationDelay: `${(data.row ?? 0) * STAGGER_MS}ms` }}>
      <div
        data-state={view.state}
        data-selected={data.selected ? "" : undefined}
        style={{ "--c": STATE_COLOR[view.state] } as React.CSSProperties}
        className="fnode h-full w-full transition-transform duration-200 group-hover:-translate-y-0.5"
      >
        <span className="fnode-edge" aria-hidden>
          {view.state === "run" && <i className="fnode-spin" />}
        </span>
        <div className="fnode-body flex h-full flex-col gap-2 p-3.5">
          <div className="flex items-center gap-2.5">
            <ProgressRing state={view.state} progress={view.progress}>
              <NodeIcon id={view.id} size={19} />
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[15px] font-bold leading-5 text-zinc-50" title={view.title}>
                {view.title}
              </b>
              {view.ai ? (
                <p className="flex items-center gap-1.5 text-xs leading-5 text-zinc-400" title={`${view.ai.label}${view.ai.note ? ` (${view.ai.note})` : ""}`}>
                  {view.ai.brand && <BrandIcon id={view.ai.brand} size={12} className="shrink-0" />}
                  <span className="min-w-0 truncate">{view.ai.label}</span>
                  {view.ai.note && <span className="shrink-0 text-amber-300/80">· {view.ai.note}</span>}
                </p>
              ) : (
                hero && <p className="truncate text-xs leading-5 text-zinc-500">{view.subtitle}</p>
              )}
            </div>
            <span className="fpill shrink-0">
              <span key={tickKey} className={view.state === "run" ? "animate-pulse" : tickKey ? "tick-pop" : ""}>
                {DOT[view.state]}
              </span>
              {view.state === "run" && pct != null ? <span key={pct} className="num-bump">{pct}%</span> : CARD_STATE_TEXT[view.state]}
            </span>
          </div>

          <div className="flex min-h-0 flex-1 items-center gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              {hero && !isThumbCard && <HeroMetric text={hero} />}
              {isThumbCard && <p className="truncate text-[15px] font-semibold text-zinc-100">{view.subtitle}</p>}
              {second && <p className="truncate text-[13px] text-zinc-400" title={second}>{second}</p>}
              {!hero && !isThumbCard && !view.yt && <p className="truncate text-[13px] text-zinc-500">{view.subtitle}</p>}
              {view.yt && (
                <div className="text-zinc-300">
                  <YtStats longId={view.yt.longId} shortId={view.yt.shortId} large />
                </div>
              )}
            </div>
            {view.thumb && <CardThumb src={view.thumb} />}
          </div>

          {view.id === "tts" && (view.state === "done" || view.state === "run") ? (
            <Waveform running={view.state === "run"} />
          ) : view.id === "youtube" && view.chips.length > 0 ? (
            <div className="flex gap-1.5 overflow-hidden">
              {view.chips.slice(0, 2).map((c) => (
                <span key={c} className="max-w-[48%] truncate rounded-md border border-white/10 bg-white/[.04] px-2 py-0.5 text-[11px] text-zinc-300">
                  {c}
                </span>
              ))}
            </div>
          ) : view.id === "seo" && view.chips.length > 0 ? (
            <div className="flex gap-1.5 overflow-hidden">
              {view.chips.slice(0, 3).map((c) => (
                <span key={c} className="truncate rounded-md border border-white/10 bg-white/[.04] px-2 py-0.5 text-[11px] text-zinc-300">
                  {c}
                </span>
              ))}
            </div>
          ) : view.links.length > 0 ? (
            <div className="nodrag flex flex-wrap gap-x-3 text-xs">
              {view.links.slice(0, 2).map((l) => (
                <SmartLink key={l.label} href={l.href} onClick={(e) => e.stopPropagation()} className="text-sky-300 underline-offset-2 hover:underline">
                  {l.label}
                </SmartLink>
              ))}
            </div>
          ) : null}

          {pct != null && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[.06]">
              <div className={`relative h-full overflow-hidden bg-gradient-to-r from-accent to-accent-2 transition-[width] duration-700 ease-out ${view.state === "run" ? "pbar-shine" : ""}`} style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>

        {view.warning && (
          <span title={view.warning} className="absolute -right-1.5 -top-1.5 z-10 grid h-6 w-6 place-items-center rounded-full border-2 border-[#0a0b12] bg-amber-400 text-xs font-bold text-black">
            !
          </span>
        )}
        {/* Dọc: vào trên, ra dưới, chip bên phải. Ngang: vào trái, ra phải, chip bên dưới. */}
        {view.id !== "trends" && <Handle type="target" position={data.horizontal ? Position.Left : Position.Top} className={handle} isConnectable={false} />}
        <Handle id="tools" type="source" position={data.horizontal ? Position.Bottom : Position.Right} className={handle} isConnectable={false} />
        {view.id !== "youtube" && <Handle id="out" type="source" position={data.horizontal ? Position.Right : Position.Bottom} className={handle} isConnectable={false} />}
      </div>
    </div>
  );
}

export const CardNode = memo(CardNodeImpl);

export type SubNodeData = { view: SubView; row?: number; horizontal?: boolean };

/** Ô icon của chip: logo hãng (nếu có) hoặc icon nét. */
function ChipIcon({ view, size }: { view: SubView; size: number }) {
  const Icon = STEP_ICONS[view.icon];
  if (view.brand) return <BrandIcon id={view.brand} size={size} />;
  return Icon ? <Icon size={size} strokeWidth={1.7} className="text-zinc-300" /> : null;
}

/**
 * Chip gắn vào thẻ cha (model, memory, giọng…): ô logo + nhãn nhỏ + giá trị thật; viền xanh khi có dữ liệu, mờ nét đứt khi chưa.
 * Vẫn là node React Flow (con của thẻ cha) → bấm mở cài đặt ở bảng chi tiết, kéo thả và lưu vị trí như trước.
 */
function SubNodeImpl({ data }: NodeProps<Node<SubNodeData>>) {
  const { view } = data;
  const delay = `${(data.row ?? 0) * STAGGER_MS + SUB_DELAY_MS}ms`;
  const tone = view.ok ? "fchip" : "fchip fchip-off";
  if (data.horizontal)
    // Chế độ ngang: ô icon trên, nhãn + giá trị dưới, xếp hàng ngang dưới thẻ cha.
    return (
      <div className={`sub-enter ${tone} flex flex-col items-center gap-1 px-1.5 pb-1.5 pt-2 text-center`} style={{ width: SUB_WIDTH_H, height: SUB_HEIGHT_H, animationDelay: delay }} title={`${view.label}: ${view.value}`}>
        <Handle type="target" position={Position.Top} className={handle} isConnectable={false} />
        <span className="fchip-tile grid h-8 w-8 shrink-0 place-items-center rounded-lg">
          <ChipIcon view={view} size={17} />
        </span>
        <span className="block w-full min-w-0 leading-tight">
          <b className="block truncate text-[11px] font-semibold text-zinc-100">{view.label}</b>
          <span className="block truncate text-[10.5px] text-zinc-400">{view.value}</span>
        </span>
      </div>
    );
  return (
    <div className={`sub-enter ${tone} flex items-center gap-2.5 py-1.5 pl-1.5 pr-3`} style={{ width: SUB_WIDTH, height: SUB_HEIGHT, animationDelay: delay }} title={`${view.label}: ${view.value}`}>
      <Handle type="target" position={Position.Left} className={handle} isConnectable={false} />
      <span className="fchip-tile grid h-8 w-8 shrink-0 place-items-center rounded-lg">
        <ChipIcon view={view} size={17} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[10px] font-medium uppercase tracking-wider text-zinc-500">{view.label}</span>
        <b className="block truncate text-[13px] font-semibold text-zinc-100">{view.value}</b>
      </span>
    </div>
  );
}

export const SubNode = memo(SubNodeImpl);

export const nodeTypes = { card: CardNode, sub: SubNode };
